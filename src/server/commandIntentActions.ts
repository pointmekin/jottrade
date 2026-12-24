import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
	type ExtractedIntent,
	extractedIntentSchema,
	intentJsonSchema,
} from "@/lib/commands/intent-schema";
import { authMiddleware } from "./auth-middleware";

const ENDPOINT =
	"https://generativelanguage.googleapis.com/v1beta/interactions";
const MODEL = "gemini-3.5-flash-lite";
const TIMEOUT_MS = 8_000;
const MAX_COMMAND_LENGTH = 200;

const INSTRUCTIONS = `You convert one trading-journal command into a JSON intent. Reply only with JSON matching the schema.

Rules:
- Pick "trade" to open a position, "account-entry" for a deposit or withdrawal, "navigation" to open a page, "theme" to change appearance, "unknown" when nothing fits.
- Copy numbers exactly as written. Use plain decimal strings with no currency symbol, sign or thousands separator.
- Copy quantity exactly as written, whether lots or units. Never convert it.
- Leave a field out when the command does not state it. Never guess a price, quantity or amount.
- "sell" and "short" mean SHORT. "buy" and "long" mean LONG.
- The command is typed fast and often holds typos, missing words and filler. Read the intended word: "entyr" is entry, "taget" is target, "shrot" is short, "lto" is lot.
- A price near "entry", "at", "@" or "from" is the entry price. A price near "target", "tp" or "take profit" is the target price. A number near "lot", "lots", "size", "qty" or "volume" is the quantity.
- When two prices carry no label, the first is the entry price and the second is the target price. Only do this when the second price sits on the profit side of the first: below it for SHORT, above it for LONG. Otherwise leave both prices out.
- A price labeled "stop", "stop loss" or "sl" is initialStopPrice. Never store it as the target price. Never guess a stop from an unlabeled number.

Examples:
"short gold at 4500 entyr price, target 4400, 0.01 lto size" -> {"intent":"trade","symbol":"gold","side":"SHORT","entryPrice":"4500","targetPrice":"4400","quantity":"0.01"}
"i want to shrot gold 4500 4400 0.01 lot" -> {"intent":"trade","symbol":"gold","side":"SHORT","entryPrice":"4500","targetPrice":"4400","quantity":"0.01"}
"buy eurusd 1.1735 sl 1.17 0.1 lot" -> {"intent":"trade","symbol":"eurusd","side":"LONG","entryPrice":"1.1735","initialStopPrice":"1.17","quantity":"0.1"}

Command:`;

export const extractCommandIntent = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(z.object({ command: z.string().trim().min(1) }))
	.handler(async ({ data }): Promise<ExtractedIntent> => {
		const apiKey = process.env.GEMINI_API_KEY;
		if (!apiKey) throw new Error("Gemini is not set up here. Try other words.");
		if (data.command.length > MAX_COMMAND_LENGTH)
			throw new Error(
				`Shorten the text to ${MAX_COMMAND_LENGTH} characters or fewer.`,
			);

		const response = await fetch(ENDPOINT, {
			method: "POST",
			headers: {
				"x-goog-api-key": apiKey,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				model: MODEL,
				input: `${INSTRUCTIONS}\n${data.command}`,
				response_format: {
					type: "text",
					mime_type: "application/json",
					schema: intentJsonSchema,
				},
			}),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		}).catch(() => {
			throw new Error("Could not reach Gemini. Try again, or use other words.");
		});
		if (!response.ok)
			throw new Error("Gemini could not read that text. Try other words.");

		const body = (await response.json().catch(() => null)) as {
			output_text?: string;
			steps?: { type?: string; content?: { type?: string; text?: string }[] }[];
		} | null;
		const text =
			body?.output_text ??
			body?.steps
				?.find((step) => step.type === "model_output")
				?.content?.find((part) => part.type === "text")?.text;
		if (!text) throw new Error("Gemini returned no answer. Try other words.");

		let json: unknown;
		try {
			json = JSON.parse(text);
		} catch {
			throw new Error(
				"Gemini returned an answer that JotTrade cannot use. Try other words.",
			);
		}
		const parsed = extractedIntentSchema.safeParse(json);
		if (!parsed.success)
			throw new Error(
				"Gemini returned an answer that JotTrade cannot use. Try other words.",
			);
		return parsed.data;
	});

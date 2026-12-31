import { z } from "zod";
import { dayClockSchema } from "./analysis-scope";

export const REQUEST_OLD =
	"This request is too old. Start the connection again in your AI tool.";

/** A signed request is about 700 characters. */
const REQUEST_MAX = 8_000;
const TOOL_NAME_MAX = 60;

/** Another site must not show the page in a frame and lead a click to "Allow reading". */
export const NO_FRAME = {
	"content-security-policy": "frame-ancestors 'none'",
	"x-frame-options": "DENY",
};

/** The query of the AI tool as one value, because the router writes a query in its own way and the signature then fails. */
export const connectRequestSchema = z.object({
	request: z
		.string()
		.regex(/^[A-Za-z0-9_-]+$/)
		.max(REQUEST_MAX),
});

export const connectChoiceSchema = connectRequestSchema.extend({
	accountIds: z.array(z.number().int().positive()).min(1).max(200),
	timeZone: dayClockSchema.shape.timeZone,
	readsNotes: z.boolean().default(false),
});

export type ConnectChoice = z.infer<typeof connectChoiceSchema>;

export type ConnectRequest = {
	/** The name that the tool gives itself. */
	name: string;
	/** The site that published the tool. JotTrade read the name from there. */
	site: string;
	returnsTo: string;
	accounts: { id: number; name: string; currency: string }[];
};

export const encodeRequest = (query: string) =>
	btoa(query).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");

export const decodeRequest = (request: string) => {
	try {
		return atob(request.replaceAll("-", "+").replaceAll("_", "/"));
	} catch {
		return "";
	}
};

/** The site that published the tool. Only a client that a test adds has no address. */
export const siteOf = (clientId: string) =>
	URL.canParse(clientId) ? new URL(clientId).host : clientId;

/** Control and direction characters could make one name look like another. */
export const toolName = (name: string | null, clientId: string) =>
	(name ?? "")
		.replaceAll(/[\p{C}\p{Zl}\p{Zp}]/gu, "")
		.trim()
		.slice(0, TOOL_NAME_MAX) || siteOf(clientId);

const THIS_COMPUTER = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Where the browser goes after the answer. */
export function returnPlace(address: string) {
	if (!URL.canParse(address)) return "an unknown address";
	const { protocol, hostname, host } = new URL(address);
	if (protocol !== "https:" && protocol !== "http:")
		return `an app on this device (${protocol.slice(0, -1)})`;
	return THIS_COMPUTER.has(hostname) ? "an app on this computer" : host;
}

import {
	createMcpHandler,
	McpServer,
	type ToolAnnotations,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import {
	clockOfAccount,
	dayFacts,
	JOURNAL_TEXT,
	NOT_KNOWN,
	syncFacts,
	ToolProblem,
} from "@/ai/answer";
import { type AiConnection, readChosenAccounts } from "@/ai/connections";
import { getPerformance } from "@/ai/performance-tool";
import { getToday } from "@/ai/today-tool";
import { ACCOUNT_KIND_LABELS, type AccountKind } from "@/lib/account";
import { PeriodPreset } from "@/lib/period";
import { TradeSide } from "@/lib/trade";

const INSTRUCTIONS = `JotTrade is the trading journal of the person who asks. These tools only read it. They cannot change a trade or place an order.
JotTrade calculates each figure. Repeat it, and do not calculate it again from other figures.
Say the account, the period and the number of trades with each figure. Say "Few trades" when the answer does. "${NOT_KNOWN}" is not zero.
Say when the last sync is old or failed.
${JOURNAL_TEXT}`;

const READS: ToolAnnotations = {
	readOnlyHint: true,
	destructiveHint: false,
	idempotentHint: true,
	openWorldHint: false,
};

const FAILED = "JotTrade could not read the journal. Try again.";

/** A question is less than 1 KB. */
const REQUEST_BYTES = 64 * 1024;

const account = z
	.number()
	.int()
	.positive()
	.optional()
	.describe(
		"The id of an account from `list_accounts`. Not needed when the connection has one account.",
	);

async function listAccounts(connection: AiConnection) {
	const accounts = await readChosenAccounts(connection);
	return {
		accounts: accounts.map((chosen) => ({
			id: chosen.id,
			name: chosen.name,
			kind: ACCOUNT_KIND_LABELS[chosen.kind as AccountKind],
			currency: chosen.currency,
			tradingDay: dayFacts(clockOfAccount(chosen, connection)),
			lastSync: syncFacts(chosen),
		})),
		journalText: JOURNAL_TEXT,
	};
}

const textOf = (text: string) => [{ type: "text" as const, text }];

/** The text of a database error can name tables and values, so only a `ToolProblem` leaves the server. */
async function answer(tool: string, read: () => Promise<object>) {
	try {
		return { content: textOf(JSON.stringify(await read())) };
	} catch (error) {
		if (error instanceof ToolProblem)
			return { content: textOf(error.message), isError: true };
		console.error(`The AI tool ${tool} failed.`, error);
		return { content: textOf(FAILED), isError: true };
	}
}

function serverFor(connection: AiConnection) {
	const server = new McpServer(
		{ name: "jottrade", title: "JotTrade", version: "1.0.0" },
		{
			instructions: INSTRUCTIONS,
			capabilities: { tools: { listChanged: false } },
		},
	);
	server.registerTool(
		"list_accounts",
		{
			title: "Accounts",
			description:
				"Lists the trading accounts that the trader chose for this connection, with the currency and the time of the last broker sync. Only reads.",
			inputSchema: z.object({}),
			annotations: READS,
		},
		() => answer("list_accounts", () => listAccounts(connection)),
	);
	server.registerTool(
		"get_today",
		{
			title: "Today",
			description:
				"Gives the result of the current trading day of one account, and what is left before each limit that the trader set. Only reads.",
			inputSchema: z.object({ account }),
			annotations: READS,
		},
		(question) => answer("get_today", () => getToday(connection, question)),
	);
	server.registerTool(
		"get_performance",
		{
			title: "Performance",
			description:
				"Gives the totals of one account in a period: result, win rate, profit factor and balance, and the same by strategy, symbol, side, weekday and session. Without a period, it is the last 90 days. Only reads.",
			inputSchema: z.object({
				account,
				period: z
					.enum(PeriodPreset)
					.exclude(["Custom"])
					.optional()
					.describe("mtd is this month, and ytd is this year."),
				from: z.iso
					.date()
					.optional()
					.describe("The first trading day, for example 2026-03-01."),
				to: z.iso.date().optional().describe("The last trading day."),
				symbol: z
					.string()
					.trim()
					.min(1)
					.max(50)
					.optional()
					.describe("Only symbols that contain this text."),
				side: z.enum(TradeSide).optional(),
			}),
			annotations: READS,
		},
		(question) =>
			answer("get_performance", () => getPerformance(connection, question)),
	);
	return server;
}

/** The tools never change while a connection is open, so there is nothing to subscribe to. */
export const answerRequest = (request: Request, connection: AiConnection) =>
	createMcpHandler(() => serverFor(connection), {
		maxSubscriptions: 0,
		maxRequestBodySize: REQUEST_BYTES,
	}).fetch(request);

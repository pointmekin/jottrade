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
import { checkTrade, checkTradeSchema } from "@/ai/check-trade-tool";
import { type AiConnection, readChosenAccounts } from "@/ai/connections";
import { getHabits } from "@/ai/habits-tool";
import { getOpenRisk } from "@/ai/open-risk-tool";
import { getPerformance } from "@/ai/performance-tool";
import { accountShape, periodShape, scopeShape } from "@/ai/question";
import { getRuleResults } from "@/ai/rules-tool";
import { searchSchema, searchTrades } from "@/ai/search-tool";
import { getToday } from "@/ai/today-tool";
import { getTrade } from "@/ai/trade-tool";
import { ACCOUNT_KIND_LABELS, type AccountKind } from "@/lib/account";
import { plural } from "@/lib/risk-rule-format";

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

async function listAccounts(connection: AiConnection) {
	const chosenAccounts = await readChosenAccounts(connection);
	const accounts = chosenAccounts.filter(({ archivedAt }) => !archivedAt);
	const archived = chosenAccounts.length - accounts.length;
	return {
		accounts: accounts.map((chosen) => ({
			id: chosen.id,
			name: chosen.name,
			kind: ACCOUNT_KIND_LABELS[chosen.kind as AccountKind],
			currency: chosen.currency,
			tradingDay: dayFacts(clockOfAccount(chosen, connection)),
			lastSync: syncFacts(chosen),
		})),
		...(archived > 0 && {
			archived: `The trader archived ${plural(archived, "account")} of this connection. This tool gets no data from an archived account.`,
		}),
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

function addTool<Shape extends z.ZodRawShape>(
	server: McpServer,
	name: string,
	tool: { title: string; description: string; question: z.ZodObject<Shape> },
	read: (question: z.output<z.ZodObject<Shape>>) => Promise<object>,
) {
	server.registerTool(
		name,
		{
			title: tool.title,
			description: `${tool.description} Only reads.`,
			inputSchema: tool.question,
			annotations: READS,
		},
		// The type of the package does not follow a generic shape. It validates the question with it.
		(question: unknown) =>
			answer(name, () => read(question as z.output<z.ZodObject<Shape>>)),
	);
}

function addAccountTools(server: McpServer, connection: AiConnection) {
	addTool(
		server,
		"list_accounts",
		{
			title: "Accounts",
			description:
				"Lists the trading accounts that the trader chose for this connection, with the currency and the time of the last broker sync.",
			question: z.object({}),
		},
		() => listAccounts(connection),
	);
	addTool(
		server,
		"get_today",
		{
			title: "Today",
			description:
				"Gives the result of the current trading day of one account, and what is left before each limit that the trader set.",
			question: z.object(accountShape),
		},
		(question) => getToday(connection, question),
	);
	addTool(
		server,
		"get_open_risk",
		{
			title: "Open risk",
			description:
				"Gives each open trade of one account with its stop, its risk and its last price, and the risk of all of them.",
			question: z.object(accountShape),
		},
		(question) => getOpenRisk(connection, question),
	);
}

function addTradeTools(server: McpServer, connection: AiConnection) {
	addTool(
		server,
		"search_trades",
		{
			title: "Trades",
			description:
				"Finds trades of one account with the filters of the Trades page. Gives 50 trades in a page, and the count and the result of all matching trades. Without a period, it is the last 90 days. For totals by strategy, symbol or weekday, use `get_performance`.",
			question: searchSchema,
		},
		(question) => searchTrades(connection, question),
	);
	addTool(
		server,
		"get_trade",
		{
			title: "One trade",
			description:
				"Gives one trade with its plan, its fills, its result and its rule check. It gives the notes only when the trader turned them on for this connection.",
			question: z.object({
				...accountShape,
				trade: z
					.number()
					.int()
					.positive()
					.max(2_147_483_647)
					.describe("The id of a trade from another tool."),
			}),
		},
		(question) => getTrade(connection, question),
	);
	addTool(
		server,
		"check_trade",
		{
			title: "Check a planned trade",
			description:
				'Checks a trade that the trader thinks about against the trading rules of one account, as "Log trade" does, and counts the open trades of the symbol. Saves nothing and places no order. It is not an opinion: never call the trade good or safe, also when each rule is kept.',
			question: checkTradeSchema,
		},
		(question) => checkTrade(connection, question),
	);
}

function addInsightTools(server: McpServer, connection: AiConnection) {
	addTool(
		server,
		"get_performance",
		{
			title: "Performance",
			description:
				"Gives the totals of one account in a period: result, win rate, profit factor and balance, and the same by strategy, symbol, side, weekday and session. Without a period, it is the last 90 days.",
			question: z.object(scopeShape),
		},
		(question) => getPerformance(connection, question),
	);
	addTool(
		server,
		"get_habits",
		{
			title: "Habits",
			description:
				"Gives the habits of one account in a period and which ones stand out: mistakes, trades after a loss, the order in the day, the wait after a loss, and adds to a losing trade. Without a period, it is the last 90 days.",
			question: z.object(scopeShape),
		},
		(question) => getHabits(connection, question),
	);
	addTool(
		server,
		"get_rule_results",
		{
			title: "Rule results",
			description:
				'Gives the trading rules of one account, how often each was kept, broken or "Not known" in a period, and the newest breaks. Without a period, it is the last 90 days.',
			question: z.object(periodShape),
		},
		(question) => getRuleResults(connection, question),
	);
}

function serverFor(connection: AiConnection) {
	const server = new McpServer(
		{ name: "jottrade", title: "JotTrade", version: "1.0.0" },
		{
			instructions: INSTRUCTIONS,
			capabilities: { tools: { listChanged: false } },
		},
	);
	addAccountTools(server, connection);
	addTradeTools(server, connection);
	addInsightTools(server, connection);
	return server;
}

/** The tools never change while a connection is open, so there is nothing to subscribe to. */
export const answerRequest = (request: Request, connection: AiConnection) =>
	createMcpHandler(() => serverFor(connection), {
		maxSubscriptions: 0,
		maxRequestBodySize: REQUEST_BYTES,
	}).fetch(request);

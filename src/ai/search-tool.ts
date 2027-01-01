import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import {
	countClosed,
	JOURNAL_TEXT,
	known,
	knownNumber,
	knownRounded,
	missingResults,
	ToolProblem,
	tradeCount,
} from "@/ai/answer";
import type { AiConnection } from "@/ai/connections";
import { filterFacts, resolveQuestion, scopeShape } from "@/ai/question";
import { db } from "@/db";
import { resolveAccounts } from "@/db/account-scope";
import { strategies, tags, trades, tradeTags } from "@/db/schema";
import { positionRow } from "@/db/trade-filter";
import { loadTrades } from "@/db/trades";
import { loadSessions } from "@/db/trading-sessions";
import { tradeFilterSchema } from "@/lib/analysis-scope";
import { NO_STRATEGY } from "@/lib/journal-search";
import { partlyClosedLabel } from "@/lib/position";
import { lowerFirst } from "@/lib/rule-check-text";
import {
	isSameMistake,
	MISTAKES,
	mistakeLabel,
	mistakesOf,
	TRADE_SIDE_LABEL,
	TRADE_STATUS_LABEL,
	TradeStatus,
} from "@/lib/trade";
import { tradeDay } from "@/lib/trade-list";
import { calculateRealizedR } from "@/lib/trade-risk";
import {
	describeTradeSort,
	SortDirection,
	TradeSortField,
} from "@/lib/trade-sort";
import type { DayClock } from "@/lib/trading-day";
import { OTHER_SESSION, sessionGroups } from "@/lib/trading-session";

const nameSchema = z.string().trim().min(1).max(200).optional();

const { status, adherence, ruleCheck, confidence, weekday, entryHour, habits } =
	tradeFilterSchema.shape;

const filterShape = {
	status,
	strategy: nameSchema.describe(
		`The name of a strategy, or "${NO_STRATEGY}" for trades without one.`,
	),
	tag: nameSchema.describe("The name of a tag."),
	mistake: nameSchema.describe("The name of a mistake."),
	planFollowed: adherence.describe("The own answer of the trader in review."),
	ruleCheck: ruleCheck.describe(
		"The worst result of the check that JotTrade saved at entry. not_set is a trade without a check.",
	),
	confidence,
	weekday: weekday.describe("0 is Sunday."),
	entryHour,
	session: nameSchema.describe(
		`The name of a session of the trader, or "${OTHER_SESSION.name}" for trades outside them. The entry decides. \`get_performance\` has the names and the times.`,
	),
	habits: habits.describe("A trade must be in each group."),
};

export const searchSchema = z.object({
	...scopeShape,
	...filterShape,
	sort: z.enum(TradeSortField).default(TradeSortField.Day),
	direction: z.enum(SortDirection).default(SortDirection.Desc),
	page: z.number().int().min(1).max(100_000).default(1),
});

type SearchQuestion = z.infer<typeof searchSchema>;

const askedFilters = searchSchema.pick({
	symbol: true,
	side: true,
	...(Object.fromEntries(
		Object.keys(filterShape).map((name) => [name, true]),
	) as Record<keyof typeof filterShape, true>),
});

const sameName = (
	column: typeof strategies.name | typeof tags.name,
	name: string,
) => eq(sql`lower(${column})`, name.toLowerCase());

const ofAccount = (userId: string, portfolioId: number) =>
	and(
		positionRow,
		eq(trades.userId, userId),
		eq(trades.portfolioId, portfolioId),
	);

/** The answer must not tell that a name is only in an account that the trader did not choose. */
async function strategyId(userId: string, portfolioId: number, name: string) {
	if (name === NO_STRATEGY) return NO_STRATEGY;
	const found = await db
		.selectDistinct({ id: strategies.id })
		.from(strategies)
		.innerJoin(trades, eq(trades.setupId, strategies.id))
		.where(
			and(
				ofAccount(userId, portfolioId),
				eq(strategies.userId, userId),
				sameName(strategies.name, name),
			),
		);
	if (found.length === 0)
		throw new ToolProblem("No trade of this account has this strategy.");
	if (found.length > 1)
		throw new ToolProblem(
			"This account has more than one strategy with this name, so JotTrade cannot choose one.",
		);
	return found[0].id;
}

async function tagId(userId: string, portfolioId: number, name: string) {
	const [found] = await db
		.select({ id: tags.id })
		.from(tags)
		.innerJoin(tradeTags, eq(tradeTags.tagId, tags.id))
		.innerJoin(trades, eq(trades.id, tradeTags.tradeId))
		.where(
			and(
				ofAccount(userId, portfolioId),
				eq(tags.userId, userId),
				sameName(tags.name, name),
			),
		)
		.limit(1);
	if (!found) throw new ToolProblem("No trade of this account has this tag.");
	return found.id;
}

/** The keys too: an AI tool can still send the fixed names from before the trader had a list. */
async function sessionKeyOf(userId: string, asked: string) {
	const groups = sessionGroups(await loadSessions(userId));
	const text = asked.toLowerCase();
	const found =
		groups.find(({ name }) => name.toLowerCase() === text) ??
		groups.find(({ key }) => key.toLowerCase() === text);
	if (!found)
		throw new ToolProblem(
			`The trader has no session with this name. The sessions are: ${groups.map(({ name }) => name).join(", ")}.`,
		);
	return found.key;
}

/** An answer has the label of a mistake, and the journal has the stored word. */
const storedMistakes = (name: string) => [
	...new Set([
		...MISTAKES.filter((mistake) => isSameMistake(mistake, name)),
		name,
		lowerFirst(name),
	]),
];

type ListTrade = Awaited<ReturnType<typeof loadTrades>>["trades"][number];

function resultFacts(trade: ListTrade, currency: string) {
	if (trade.status === TradeStatus.Closed)
		return {
			result: knownNumber(trade.netPnl),
			r: knownRounded(calculateRealizedR(trade, currency)),
		};
	const partly = partlyClosedLabel(trade);
	return {
		...(trade.status === TradeStatus.Open && {
			resultAtLastPrice: knownNumber(trade.floatingResult),
		}),
		...(partly && { partly }),
	};
}

function tradeRow(trade: ListTrade, currency: string, clock: DayClock) {
	const isClosed = trade.status === TradeStatus.Closed;
	return {
		id: trade.id,
		symbol: trade.symbol,
		side: TRADE_SIDE_LABEL[trade.side],
		status: known(trade.status && TRADE_STATUS_LABEL[trade.status]),
		openedAt: trade.entryDate,
		...(isClosed && {
			closedAt: known(trade.exitDate),
			tradingDay: tradeDay(trade, clock),
		}),
		size: knownNumber(trade.quantity),
		entryPrice: knownNumber(trade.entryPrice),
		...(isClosed && { exitPrice: knownNumber(trade.exitPrice) }),
		...resultFacts(trade, currency),
		strategy: trade.strategyName ?? "No strategy",
		tags: trade.tags.map(({ name }) => name),
		mistakes: mistakesOf(trade.mistake).map(mistakeLabel),
	};
}

/** The filters of the Trades page. A name becomes what the journal stores. */
async function filtersOf(
	userId: string,
	portfolioId: number,
	question: SearchQuestion,
) {
	const { strategy, tag, mistake, session } = question;
	const [setupId, tagged, sessionKey] = await Promise.all([
		strategy ? strategyId(userId, portfolioId, strategy) : undefined,
		tag ? tagId(userId, portfolioId, tag) : undefined,
		session ? sessionKeyOf(userId, session) : undefined,
	]);
	return {
		status: question.status,
		setupId,
		tagIds: tagged ? [tagged] : undefined,
		mistake: mistake ? storedMistakes(mistake) : undefined,
		adherence: question.planFollowed,
		ruleCheck: question.ruleCheck,
		confidence: question.confidence,
		weekday: question.weekday,
		entryHour: question.entryHour,
		session: sessionKey,
		habits: question.habits,
	};
}

/** One page of the Trades page, with the totals of the whole list. */
export async function searchTrades(
	connection: AiConnection,
	question: SearchQuestion,
) {
	const { userId } = connection;
	const { account, clock, scope, facts } = await resolveQuestion(
		connection,
		question,
	);
	const filter = {
		...scope,
		...(await filtersOf(userId, account.id, question)),
	};
	const order = { sort: question.sort, dir: question.direction };
	const [resolved] = await resolveAccounts(userId, filter);
	const [list, { withoutResult }] = await Promise.all([
		loadTrades(userId, { ...filter, ...order, page: question.page }),
		countClosed(userId, resolved),
	]);
	return {
		...facts,
		filters: filterFacts(askedFilters.parse(question)),
		matchingTrades: list.total,
		openTrades: list.open.count,
		pendingTrades: list.pending.count,
		...tradeCount(list.closedSummary.count),
		resultOfClosedTrades: list.closedSummary.netPnl,
		...missingResults(withoutResult),
		about:
			"The counts and the result are for all pages. An open or pending trade is in every period after its entry.",
		order: describeTradeSort(order),
		page: question.page,
		pages: Math.ceil(list.total / list.pageSize),
		trades: list.trades.map((trade) =>
			tradeRow(trade, account.currency, clock),
		),
		journalText: JOURNAL_TEXT,
	};
}

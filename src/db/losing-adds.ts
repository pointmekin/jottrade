import {
	and,
	asc,
	eq,
	gte,
	inArray,
	isNull,
	lt,
	lte,
	ne,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import { db } from "@/db";
import { loadBinanceFills } from "@/db/broker-deals";
import { tradeExecutions, trades } from "@/db/schema";
import { positionRow } from "@/db/trade-filter";
import { episodeFills, replaySymbol } from "@/lib/binance-positions";
import { Broker } from "@/lib/broker";
import { groupBy } from "@/lib/group-by";
import { BROKER_SYNC_SOURCES } from "@/lib/import-record";
import {
	type AddCheck,
	AddOutcome,
	losingAdds,
	savedFills,
	toAddFill,
} from "@/lib/losing-add";
import type { PositionTrade } from "@/lib/open-positions";
import type { PositionFill } from "@/lib/position";
import { type Trade, TradeStatus } from "@/lib/trade";

/** The trade that a read is for. */
type Target = Pick<
	Trade,
	"symbol" | "side" | "status" | "entryDate" | "exitDate"
>;

/**
 * Only a trade that was open during this one can change its check. A close
 * without a time, or before its entry, counts as still open, as in `savedFills`.
 */
const openDuring = ({ symbol, side, status, entryDate, exitDate }: Target) =>
	and(
		eq(trades.symbol, symbol),
		eq(trades.side, side),
		or(
			ne(trades.status, TradeStatus.Closed),
			isNull(trades.exitDate),
			gte(trades.exitDate, entryDate),
			lt(trades.exitDate, trades.entryDate),
		),
		status === TradeStatus.Closed && exitDate && exitDate >= entryDate
			? lte(trades.entryDate, exitDate)
			: undefined,
	);

/** Only these trades can be open at a moment. */
const openAt = (moment: Date) =>
	and(
		lte(trades.entryDate, moment),
		or(
			ne(trades.status, TradeStatus.Closed),
			isNull(trades.exitDate),
			gte(trades.exitDate, moment),
			lt(trades.exitDate, trades.entryDate),
		),
	);

const readTrades = (userId: string, portfolioIds: number[], only?: SQL) =>
	db
		.select({
			id: trades.id,
			portfolioId: trades.portfolioId,
			symbol: trades.symbol,
			side: trades.side,
			status: trades.status,
			entryDate: trades.entryDate,
			exitDate: trades.exitDate,
			entryPrice: trades.entryPrice,
			quantity: trades.quantity,
			executionCount: trades.executionCount,
			brokerSource: trades.brokerSource,
			brokerTicket: trades.brokerTicket,
			imported: sql<boolean>`(${trades.importHash} is not null or ${trades.brokerSource} is not null)`,
		})
		.from(trades)
		.where(
			and(
				positionRow,
				eq(trades.userId, userId),
				inArray(trades.portfolioId, portfolioIds),
				only,
			),
		)
		.orderBy(asc(trades.id));

type TradeRow = Awaited<ReturnType<typeof readTrades>>[number];

async function readExecutions(userId: string, rows: TradeRow[]) {
	const ids = rows.filter((row) => row.executionCount > 0).map(({ id }) => id);
	const fills = ids.length
		? await db
				.select({
					tradeId: tradeExecutions.tradeId,
					kind: tradeExecutions.kind,
					executedAt: tradeExecutions.executedAt,
					price: tradeExecutions.price,
					quantity: tradeExecutions.quantity,
					sourceTradeId: tradeExecutions.sourceTradeId,
				})
				.from(tradeExecutions)
				.where(
					and(
						eq(tradeExecutions.userId, userId),
						inArray(tradeExecutions.tradeId, ids),
					),
				)
				.orderBy(asc(tradeExecutions.executedAt), asc(tradeExecutions.sequence))
		: [];
	return groupBy(fills, ({ tradeId }) => tradeId);
}

const isBinance = ({ brokerSource }: TradeRow) =>
	brokerSource === BROKER_SYNC_SOURCES[Broker.Binance];

const ticketKey = (portfolioId: number, ticket: string | null) =>
	`${portfolioId}:${ticket}`;

/** A Binance trade is a whole position with its average price. The ledger of the sync has the entries. */
async function readBinanceFills(
	userId: string,
	rows: TradeRow[],
	symbol?: string,
) {
	const accounts = new Set(
		rows.filter(isBinance).map(({ portfolioId }) => portfolioId),
	);
	const byTicket = new Map<string, PositionFill[]>();
	if (accounts.size === 0) return byTicket;
	const ledger = await loadBinanceFills(userId, [...accounts], symbol);
	const symbols = groupBy(ledger, ({ portfolioId, deal }) =>
		ticketKey(portfolioId, deal.symbol),
	);
	for (const group of symbols.values()) {
		const replay = replaySymbol(group.map(({ deal }) => deal));
		for (const [ticket, fills] of episodeFills(replay))
			byTicket.set(ticketKey(group[0].portfolioId, ticket), fills);
	}
	return byTicket;
}

/** The trades with every entry and exit that the journal knows. */
async function loadAddTrades(
	userId: string,
	portfolioIds: number[],
	{ only, symbol }: { only?: SQL; symbol?: string } = {},
) {
	if (portfolioIds.length === 0) return [];
	const rows = await readTrades(userId, portfolioIds, only);
	const [executions, binance] = await Promise.all([
		readExecutions(userId, rows),
		readBinanceFills(userId, rows, symbol),
	]);
	return rows.map((row) => {
		const saved = executions.get(row.id);
		const fills =
			saved ?? binance.get(ticketKey(row.portfolioId, row.brokerTicket));
		return {
			...row,
			fills: fills?.map(toAddFill) ?? savedFills(row),
			isAverage: !fills && isBinance(row),
			// A grouped position has the rows of its broker.
			isTyped: !row.imported && !saved?.some((fill) => fill.sourceTradeId),
		};
	});
}

/** The positions of an account for its rules: all of them, or only what was open at a moment. */
export async function loadPositions(
	userId: string,
	portfolioId: number,
	moment?: Date,
): Promise<PositionTrade[]> {
	const rows = await loadAddTrades(userId, [portfolioId], {
		only: moment && openAt(moment),
	});
	return rows.map((row) => ({
		id: row.id,
		portfolioId,
		symbol: row.symbol,
		side: row.side,
		status: row.status,
		fills: row.fills,
		isAverage: row.isAverage,
		isTyped: row.isTyped,
		imported: row.imported,
		brokerSource: row.brokerSource,
		brokerTicket: row.brokerTicket,
	}));
}

/** The check of each trade of some accounts, from their whole history. */
export const loadLosingAdds = async (userId: string, portfolioIds: number[]) =>
	losingAdds(await loadAddTrades(userId, portfolioIds));

/** The trades that added to a losing trade, by account. */
export async function loadLosingAddIds(userId: string, portfolioIds: number[]) {
	const rows = await loadAddTrades(userId, portfolioIds);
	const checks = losingAdds(rows);
	const added = rows.filter(
		({ id }) => checks.get(id)?.outcome === AddOutcome.Added,
	);
	return new Map(
		Array.from(
			groupBy(added, ({ portfolioId }) => portfolioId),
			([account, group]) => [account, group.map(({ id }) => id)],
		),
	);
}

/** Null for a trade that has no check: a pending order, or a row of a grouped position. */
export async function loadLosingAdd(
	userId: string,
	{ id, portfolioId, ...target }: Target & { id: number; portfolioId: number },
): Promise<AddCheck | null> {
	const rows = await loadAddTrades(userId, [portfolioId], {
		only: openDuring(target),
		symbol: target.symbol,
	});
	return losingAdds(rows).get(id) ?? null;
}

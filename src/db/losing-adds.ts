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

const readTrades = (userId: string, portfolioIds: number[], target?: Target) =>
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
		})
		.from(trades)
		.where(
			and(
				positionRow,
				eq(trades.userId, userId),
				inArray(trades.portfolioId, portfolioIds),
				target && openDuring(target),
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
	target?: Target,
) {
	const accounts = new Set(
		rows.filter(isBinance).map(({ portfolioId }) => portfolioId),
	);
	const byTicket = new Map<string, PositionFill[]>();
	if (accounts.size === 0) return byTicket;
	const ledger = await loadBinanceFills(userId, [...accounts], target?.symbol);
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

async function loadChecks(
	userId: string,
	portfolioIds: number[],
	target?: Target,
): Promise<{ rows: TradeRow[]; checks: Map<number, AddCheck> }> {
	if (portfolioIds.length === 0) return { rows: [], checks: new Map() };
	const rows = await readTrades(userId, portfolioIds, target);
	const [executions, binance] = await Promise.all([
		readExecutions(userId, rows),
		readBinanceFills(userId, rows, target),
	]);
	const checks = losingAdds(
		rows.map((row) => {
			const fills =
				executions.get(row.id) ??
				binance.get(ticketKey(row.portfolioId, row.brokerTicket));
			return {
				...row,
				fills: fills?.map(toAddFill) ?? savedFills(row),
				isAverage: !fills && isBinance(row),
			};
		}),
	);
	return { rows, checks };
}

/** The check of each trade of some accounts, from their whole history. */
export const loadLosingAdds = async (userId: string, portfolioIds: number[]) =>
	(await loadChecks(userId, portfolioIds)).checks;

/** The trades that added to a losing trade, by account. */
export async function loadLosingAddIds(userId: string, portfolioIds: number[]) {
	const { rows, checks } = await loadChecks(userId, portfolioIds);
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
	const { checks } = await loadChecks(userId, [portfolioId], target);
	return checks.get(id) ?? null;
}

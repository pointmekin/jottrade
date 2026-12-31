import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
	inCurrency,
	lockPortfolioInCurrency,
	requireOwnedPortfolio,
} from "@/db/portfolios";
import { tradeExecutions, trades } from "@/db/schema";
import { ownedTrade } from "@/db/trade-filter";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { isPlatformSource } from "@/lib/import-record";
import {
	ExecutionKind,
	type PositionFill,
	type PositionInstrument,
	positionErrorMessage,
	positionTotals,
	type Realization,
	replayPosition,
	toRealizations,
} from "@/lib/position";
import { TradeStatus } from "@/lib/trade";
import { savedPointValue, savedUnitQuote } from "@/lib/trade-update";

const STALE_MESSAGE = "Trade changed. Reload before saving.";

type StoredTrade = typeof trades.$inferSelect;
export type ExecutionFill = PositionFill & {
	id?: number;
	sourceTradeId?: number | null;
};
export type Position = {
	trade: StoredTrade;
	instrument: PositionInstrument;
	fills: ExecutionFill[];
};

// A trade with no fill rows is one entry and, when closed, one exit, from its own columns.
function implicitFills(trade: StoredTrade): ExecutionFill[] {
	if (!trade.entryPrice || !trade.quantity) return [];
	const fees = trade.fees ?? "0";
	const entry = {
		kind: ExecutionKind.Entry,
		executedAt: trade.entryDate,
		price: trade.entryPrice,
		quantity: trade.quantity,
		fees: trade.exitPrice ? "0" : fees,
	};
	if (!trade.exitPrice) return [entry];
	return [
		entry,
		{
			kind: ExecutionKind.Exit,
			executedAt: trade.exitDate ?? trade.entryDate,
			price: trade.exitPrice,
			quantity: trade.quantity,
			fees,
			exitQuoteToAccountRate: trade.exitQuoteToAccountRate ?? undefined,
		},
	];
}

/**
 * An exit from before JotTrade read the currency of an open plan can have no rate.
 * Its result was never converted, so it stays that way and the fills stay readable.
 */
function quoteOfFills(
	trade: StoredTrade,
	fills: ExecutionFill[],
	accountCurrency: string,
) {
	const quote = savedUnitQuote(trade);
	const isUnconverted =
		quote !== accountCurrency &&
		fills.some(
			(fill) =>
				fill.kind === ExecutionKind.Exit && !fill.exitQuoteToAccountRate,
		);
	return isUnconverted ? undefined : quote || undefined;
}

export async function loadPosition(
	userId: string,
	tradeId: number,
): Promise<Position> {
	const [trade] = await db
		.select()
		.from(trades)
		.where(ownedTrade(userId, tradeId));
	if (!trade) throw new Error("Trade not found");
	const portfolio = await requireOwnedPortfolio(userId, trade.portfolioId);
	const accountCurrency = portfolio.currency ?? DEFAULT_CURRENCY;
	const toPosition = (fills: ExecutionFill[]) => ({
		trade,
		instrument: {
			symbol: trade.symbol,
			accountCurrency,
			confirmedUnitQuoteCurrency: quoteOfFills(trade, fills, accountCurrency),
			pointValue: savedPointValue(trade),
		},
		fills,
	});
	if (trade.executionCount === 0) return toPosition(implicitFills(trade));
	const rows = await db
		.select()
		.from(tradeExecutions)
		.where(
			and(
				eq(tradeExecutions.tradeId, tradeId),
				eq(tradeExecutions.userId, userId),
			),
		)
		.orderBy(asc(tradeExecutions.executedAt), asc(tradeExecutions.sequence));
	const fills = rows.map((row) => ({
		id: row.id,
		kind: row.kind,
		executedAt: row.executedAt,
		price: row.price,
		quantity: row.quantity,
		fees: row.fees,
		exitQuoteToAccountRate: row.exitQuoteToAccountRate ?? undefined,
		sourceTradeId: row.sourceTradeId,
		brokerRealizedPnl:
			row.sourceTradeId || isPlatformSource(trade.brokerSource)
				? row.realizedPnl
				: undefined,
	}));
	return toPosition(fills);
}

function assertMaterializable({ trade, instrument, fills }: Position) {
	if (trade.importHash || trade.brokerSource)
		throw new Error(
			"Broker rows cannot get manual fills. Group imported rows instead.",
		);
	if (fills.length === 0)
		throw new Error("Enter the entry price and quantity first.");
	if ((trade.status === TradeStatus.Closed) !== Boolean(trade.exitPrice))
		throw new Error(
			"The trade status and exit price do not match. Edit the trade first.",
		);
	if (!trade.exitPrice) return;
	const replay = replayPosition(trade.side, fills, instrument);
	if (!replay.ok) throw new Error(positionErrorMessage(replay));
	const difference = Math.abs(
		Number(positionTotals(trade.side, replay.steps).netPnl) -
			Number(trade.netPnl),
	);
	if (trade.netPnl === null || difference >= 0.005)
		throw new Error(
			"The recalculated P&L differs from the saved P&L. Edit the trade first.",
		);
}

/** Reads the position for a fill write. The first write turns the implicit fills into rows. */
export async function loadPositionForWrite(
	userId: string,
	tradeId: number,
	expectedRevision: number,
) {
	const position = await loadPosition(userId, tradeId);
	if (position.trade.editRevision !== expectedRevision)
		throw new Error(STALE_MESSAGE);
	if (position.fills.some((fill) => fill.sourceTradeId))
		throw new Error(
			"A grouped position keeps its broker fills. Ungroup it to change them.",
		);
	if (
		position.trade.executionCount === 0 ||
		isPlatformSource(position.trade.brokerSource)
	)
		assertMaterializable(position);
	return position;
}

/** Replays the fills, then replaces the fill rows and the trade totals in one transaction. */
export async function writePositionFills(
	userId: string,
	{ trade, instrument }: Position,
	fills: ExecutionFill[],
	expectedRevision: number,
) {
	const replay = replayPosition(trade.side, fills, instrument);
	if (!replay.ok) throw new Error(positionErrorMessage(replay));
	const totals = positionTotals(trade.side, replay.steps);
	const rows = replay.steps.map((step, index) => {
		const fill = step.fill as ExecutionFill;
		return {
			id: fill.id,
			userId,
			portfolioId: trade.portfolioId,
			tradeId: trade.id,
			kind: fill.kind,
			executedAt: fill.executedAt,
			price: fill.price,
			quantity: fill.quantity,
			fees: fill.fees || "0",
			exitQuoteToAccountRate: fill.exitQuoteToAccountRate || null,
			realizedPnl: step.realizedPnl?.toFixed(2) ?? null,
			sourceTradeId: fill.sourceTradeId ?? null,
			sequence: index + 1,
		};
	});
	const isOwnedAtRevision = and(
		ownedTrade(userId, trade.id),
		eq(trades.editRevision, expectedRevision),
	);
	try {
		const { portfolioId } = trade;
		const { accountCurrency } = instrument;
		const batch = [
			lockPortfolioInCurrency(userId, portfolioId, accountCurrency),
			// Division by zero rolls back the batch when the revision changed.
			db.execute(
				sql`SELECT 1/count(*)::int FROM (SELECT id FROM trades WHERE ${isOwnedAtRevision} FOR UPDATE) AS locked`,
			),
			db
				.delete(tradeExecutions)
				.where(
					and(
						eq(tradeExecutions.tradeId, trade.id),
						eq(tradeExecutions.userId, userId),
					),
				),
			db.insert(tradeExecutions).values(rows),
			db
				.update(trades)
				.set({
					...totals,
					executionCount: rows.length,
					editRevision: sql`${trades.editRevision} + 1`,
				})
				.where(isOwnedAtRevision)
				.returning({ id: trades.id }),
		] as const;
		const results = await inCurrency(
			{ userId, portfolioId },
			accountCurrency,
			() => db.batch(batch),
		);
		if (!(results.at(-1) as { id: number }[]).length)
			throw new Error(STALE_MESSAGE);
	} catch (error) {
		const [current] = await db
			.select({ editRevision: trades.editRevision })
			.from(trades)
			.where(ownedTrade(userId, trade.id));
		if (current?.editRevision !== expectedRevision)
			throw new Error(STALE_MESSAGE);
		throw error;
	}
}

type CashRow = {
	id: number;
	executionCount: number;
	status: string | null;
	netPnl: number | null;
};

/** Adds the exit fills to each trade with fills. A trade without fills gets no `realizations`. */
export async function withRealizations<T extends CashRow>(
	userId: string,
	rows: T[],
): Promise<(T & { realizations?: Realization[] })[]> {
	const ids = rows.filter((row) => row.executionCount > 0).map((row) => row.id);
	if (ids.length === 0) return rows;
	const exits = await db
		.select({
			tradeId: tradeExecutions.tradeId,
			executedAt: tradeExecutions.executedAt,
			realizedPnl: tradeExecutions.realizedPnl,
		})
		.from(tradeExecutions)
		.where(
			and(
				eq(tradeExecutions.userId, userId),
				eq(tradeExecutions.kind, ExecutionKind.Exit),
				inArray(tradeExecutions.tradeId, ids),
			),
		)
		.orderBy(asc(tradeExecutions.executedAt), asc(tradeExecutions.sequence));
	const byTrade = new Map<number, typeof exits>();
	for (const exit of exits)
		byTrade.set(exit.tradeId, [...(byTrade.get(exit.tradeId) ?? []), exit]);
	return rows.map((row) =>
		row.executionCount > 0
			? {
					...row,
					realizations: toRealizations(
						byTrade.get(row.id) ?? [],
						row.status === TradeStatus.Closed ? row.netPnl : null,
					),
				}
			: row,
	);
}

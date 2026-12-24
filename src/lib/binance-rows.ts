import Decimal from "decimal.js";
import {
	type BinanceDeal,
	BinanceDealType,
	type BinancePosition,
	isFunding,
	isTradeIncome,
	marketKey,
	money,
} from "./binance-ledger";
import {
	type Episode,
	type Portion,
	portionsOf,
	replaySymbol,
	type SymbolReplay,
} from "./binance-positions";
import { Broker } from "./broker";
import {
	BROKER_NAME_COLUMN,
	BROKER_RECORD_COLUMN,
	type KnownEntry,
	type StoredDeal,
} from "./broker-ledger";
import type { CsvRow } from "./import-values";

export type BinanceRows = {
	trades: CsvRow[];
	adjustments: CsvRow[];
	/** Profit, fees and funding of the positions that the journal has not closed yet. */
	openCharges: string;
	/** Deals that must stay pending, because Binance has not reported all of their symbol. */
	heldDealIds: string[];
	/** Symbols whose trades still do not add up to the position after the waiting time. */
	unexplained: string[];
	/** The ticket of the open trade of each market whose trades add up to the position. */
	openTickets: Map<string, string>;
};

/** Binance can report a trade, its profit and the new position a little apart. */
const SETTLE_MS = 10 * 60_000;

const TRANSFERS = new Set([
	"TRANSFER",
	"INTERNAL_TRANSFER",
	"CROSS_COLLATERAL_TRANSFER",
	"STRATEGY_UMFUTURES_TRANSFER",
]);
const LABELS: Record<string, string> = {
	INSURANCE_CLEAR: "Liquidation fee",
	REALIZED_PNL: "Realized P&L",
	COMMISSION_REBATE: "Commission rebate",
	DELIVERED_SETTELMENT: "Delivery settlement",
};

function entryLabel({ type, profit }: BinanceDeal) {
	if (TRANSFERS.has(type))
		return money(profit).lt(0) ? "Withdrawal" : "Deposit";
	const words = type.toLowerCase().replaceAll("_", " ");
	return LABELS[type] ?? words.charAt(0).toUpperCase() + words.slice(1);
}

const isIncome = ({ type }: BinanceDeal) =>
	type !== BinanceDealType.Fill && type !== BinanceDealType.Start;
const isAttached = (deal: BinanceDeal) =>
	isTradeIncome(deal) || isFunding(deal);

/** The profit formula of a position gives the entry price when its opening trades are too old to read. */
function averageEntry(episode: Episode): string {
	const { entry, exit, realized, isLong, isFromStart } = episode;
	if (!isFromStart)
		return entry.value.div(entry.quantity).toSignificantDigits(12).toFixed();
	const move = realized.div(exit.quantity);
	const price = exit.value.div(exit.quantity);
	const value = isLong ? price.minus(move) : price.plus(move);
	return value.gt(0) ? value.toSignificantDigits(12).toFixed() : "";
}

function tradeRow(
	accountId: string,
	episode: Episode,
	known: KnownEntry | undefined,
	recordId: string,
	values: CsvRow,
): CsvRow {
	return {
		ticket: episode.ticket,
		symbol: episode.symbol,
		type: episode.isLong ? "buy" : "sell",
		opening_time_utc: episode.openedAt ?? known?.time ?? "",
		closing_time_utc: "",
		closing_price: "",
		profit: "",
		commission: "0",
		swap: "0",
		close_reason: "",
		...values,
		[BROKER_RECORD_COLUMN]: `${accountId}:${recordId}`,
		[BROKER_NAME_COLUMN]: Broker.Binance,
	};
}

type Charges = { profit: Decimal; commission: Decimal; funding: Decimal };

function sumCharges(portions: Portion[]): Charges {
	const total = {
		profit: new Decimal(0),
		commission: new Decimal(0),
		funding: new Decimal(0),
	};
	for (const { deal, amount } of portions) {
		if (isFunding(deal)) total.funding = total.funding.plus(amount);
		else if (deal.type === BinanceDealType.Commission)
			total.commission = total.commission.plus(amount);
		else total.profit = total.profit.plus(amount);
	}
	return total;
}

const total = (portions: { amount: Decimal }[]) =>
	portions.reduce((sum, { amount }) => sum.plus(amount), new Decimal(0));

function closedRow(
	accountId: string,
	episode: Episode,
	closing: StoredDeal<BinanceDeal>,
	portions: Portion[],
	known: KnownEntry | undefined,
): CsvRow {
	const charges = sumCharges(portions);
	return tradeRow(accountId, episode, known, closing.dealId, {
		lots: episode.exit.quantity.toFixed(),
		opening_price: averageEntry(episode),
		closing_time_utc: closing.time,
		closing_price: episode.exit.value
			.div(episode.exit.quantity)
			.toSignificantDigits(12)
			.toFixed(),
		profit: charges.profit.toFixed(),
		commission: charges.commission.toFixed(),
		swap: charges.funding.toFixed(),
	});
}

/** The last trade is in the record ID, so each change of the position updates the open trade. */
const openRow = (
	accountId: string,
	episode: Episode,
	position: BinancePosition,
	known: KnownEntry | undefined,
) =>
	tradeRow(
		accountId,
		episode,
		known,
		`open:${episode.lastFill?.dealId ?? episode.ticket}`,
		{
			lots: money(position.amount).abs().toFixed(),
			opening_price: position.entryPrice,
		},
	);

const adjustmentRow = (
	accountId: string,
	deal: BinanceDeal,
	amount: Decimal,
): CsvRow => ({
	Symbol: deal.symbol ?? "",
	Type: entryLabel(deal),
	Lots: "",
	"Position ID": "",
	"Adjustment date": deal.time,
	Adjustment: amount.toFixed(),
	[BROKER_RECORD_COLUMN]: `${accountId}:${deal.dealId}`,
	[BROKER_NAME_COLUMN]: Broker.Binance,
});

/** True while Binance still has to report a part of the last trades. */
function isPartial(
	{ markets, fills }: SymbolReplay,
	deals: StoredDeal<BinanceDeal>[],
	isRecent: (deal: BinanceDeal) => boolean,
) {
	const booked = new Set(
		deals.flatMap((deal) =>
			deal.type === BinanceDealType.RealizedPnl ? [deal.tradeId] : [],
		),
	);
	const isUnbooked = ({ closedBy }: Episode) =>
		closedBy !== null &&
		isRecent(closedBy) &&
		!money(closedBy.profit).isZero() &&
		!booked.has(closedBy.tradeId);
	return (
		markets.flat().some(isUnbooked) ||
		deals.some(
			(deal) =>
				isTradeIncome(deal) && isRecent(deal) && !fills.has(deal.tradeId),
		)
	);
}

function addsUp(replay: SymbolReplay, positions: BinancePosition[]) {
	const reported = new Map(
		positions.map((item) => [marketKey(item), money(item.amount)]),
	);
	return [...new Set([...replay.amounts.keys(), ...reported.keys()])].every(
		(key) =>
			(replay.amounts.get(key) ?? new Decimal(0)).eq(reported.get(key) ?? 0),
	);
}

type SymbolInput = {
	accountId: string;
	deals: StoredDeal<BinanceDeal>[];
	positions: BinancePosition[];
	knownEntries: Map<string, KnownEntry>;
	now: number;
};

/** The journal already has this closed trade, so a later charge is an entry of its own. */
const isLate = ({ episode, deal }: AttachedPortion) =>
	Boolean(episode.closedBy?.isProcessed) && !deal.isProcessed;

type AttachedPortion = Portion & { deal: StoredDeal<BinanceDeal> };

/** Splits the income between the positions and the account. */
function assignIncome(replay: SymbolReplay, deals: StoredDeal<BinanceDeal>[]) {
	const byEpisode = new Map<Episode, Portion[]>();
	const loose: { deal: StoredDeal<BinanceDeal>; amount: Decimal }[] = [];
	for (const deal of deals.filter(isIncome)) {
		const portions = (isAttached(deal) ? portionsOf(replay, deal) : []).map(
			(portion) => ({ ...portion, deal }),
		);
		for (const portion of portions.filter((item) => !isLate(item))) {
			const group = byEpisode.get(portion.episode);
			if (group) group.push(portion);
			else byEpisode.set(portion.episode, [portion]);
		}
		const amount = portions.length
			? total(portions.filter(isLate))
			: money(deal.profit);
		if (!amount.isZero()) loose.push({ deal, amount });
	}
	return { byEpisode, loose };
}

function episodeRow(
	{ accountId, positions, knownEntries }: SymbolInput,
	episode: Episode,
	portions: Portion[],
): CsvRow[] {
	const known = knownEntries.get(episode.ticket);
	if (episode.closedBy)
		return [closedRow(accountId, episode, episode.closedBy, portions, known)];
	const position = positions.find((item) => marketKey(item) === episode.market);
	return position ? [openRow(accountId, episode, position, known)] : [];
}

function symbolRows(input: SymbolInput) {
	const { accountId, deals, positions, now } = input;
	const replay = replaySymbol(deals);
	const isRecent = (deal: BinanceDeal) =>
		now - Date.parse(deal.time) < SETTLE_MS;
	const isExplained = addsUp(replay, positions);
	const isHeld = !isExplained || isPartial(replay, deals, isRecent);
	const { byEpisode, loose } = assignIncome(replay, deals);
	const episodes = replay.markets.flat();
	const portionsFor = (episode: Episode) => byEpisode.get(episode) ?? [];

	const waiting = isHeld ? loose.filter(({ deal }) => !deal.isProcessed) : [];
	const unclosed = episodes.filter(
		({ closedBy }) => !closedBy || (isHeld && !closedBy.isProcessed),
	);
	return {
		trades: isHeld
			? []
			: episodes.flatMap((episode) =>
					episodeRow(input, episode, portionsFor(episode)),
				),
		adjustments: isHeld
			? []
			: loose.map(({ deal, amount }) => adjustmentRow(accountId, deal, amount)),
		openCharges: total(waiting).plus(total(unclosed.flatMap(portionsFor))),
		openEpisodes: isExplained
			? episodes.filter(({ closedBy }) => !closedBy)
			: [],
		isHeld,
		isUnexplained: !isExplained && !deals.some(isRecent),
	};
}

const bySymbol = <T extends { symbol: string | null }>(items: T[]) => {
	const groups = new Map<string, T[]>();
	for (const item of items) {
		const symbol = item.symbol ?? "";
		const group = groups.get(symbol);
		if (group) group.push(item);
		else groups.set(symbol, [item]);
	}
	return groups;
};

/**
 * Turns the ledger of one Binance account into the rows that the CSV importer
 * reads: one row for each position, from its first trade until it is flat, and
 * one account entry for each transfer or fee outside a position.
 */
export function buildBinanceRows({
	accountId,
	deals,
	positions,
	knownEntries = new Map(),
	now,
}: {
	accountId: string;
	deals: StoredDeal<BinanceDeal>[];
	positions: BinancePosition[];
	knownEntries?: Map<string, KnownEntry>;
	now: number;
}): BinanceRows {
	const open = bySymbol(positions);
	const groups = bySymbol(deals);
	const rows: BinanceRows = {
		trades: [],
		adjustments: [],
		openCharges: "0",
		heldDealIds: [],
		unexplained: [],
		openTickets: new Map(),
	};
	let openCharges = new Decimal(0);
	for (const symbol of new Set([...groups.keys(), ...open.keys()])) {
		const group = groups.get(symbol) ?? [];
		const result = symbolRows({
			accountId,
			deals: group,
			positions: open.get(symbol) ?? [],
			knownEntries,
			now,
		});
		rows.trades.push(...result.trades);
		rows.adjustments.push(...result.adjustments);
		openCharges = openCharges.plus(result.openCharges);
		if (result.isHeld)
			rows.heldDealIds.push(...group.map((deal) => deal.dealId));
		for (const { market, ticket } of result.openEpisodes)
			rows.openTickets.set(market, ticket);
		if (result.isUnexplained) rows.unexplained.push(symbol);
	}
	return { ...rows, openCharges: openCharges.toFixed() };
}

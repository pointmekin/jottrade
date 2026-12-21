import Decimal from "decimal.js";
import type { CsvRow } from "./import-values";

export const ExnessDealType = {
	Open: "open",
	Close: "close",
	Balance: "balance",
	NullCompensation: "null_compensation",
	SwapFee: "swap_fee",
	AdminFee: "admin_fee",
	Dividend: "dividend",
	ExnessDollar: "exness_dollar",
} as const;

/** One Exness deal, with the stop, target and close reason of the order that made it. */
export type LedgerDeal = {
	dealId: string;
	positionId: string | null;
	type: string;
	time: string;
	direction: string | null;
	symbol: string | null;
	volume: string | null;
	price: string | null;
	profit: string;
	commission: string | null;
	stopLoss: string | null;
	takeProfit: string | null;
	closeReason: string | null;
};

/** `storedAt` is the time of the sync that first read the deal. */
export type StoredDeal = LedgerDeal & { storedAt: number };

export type OpenPosition = {
	positionId: string;
	direction: string;
	symbol: string;
	volume: string;
	openPrice: string | null;
	time: string;
};

/** The entry of a position whose opening deal is older than the ledger. */
export type KnownEntry = { time: string; price: string };

export type ExnessRows = {
	trades: CsvRow[];
	adjustments: CsvRow[];
	/** Commission and swap already charged for positions that are still open. */
	openCharges: string;
};

export const BROKER_RECORD_COLUMN = "broker_record_id";
export const OPENING_STOP_COLUMN = "opening_stop_loss";
export const OPENING_TARGET_COLUMN = "opening_take_profit";

const FUNDING_LABELS: Record<string, string> = {
	[ExnessDealType.NullCompensation]: "Negative balance compensation",
	[ExnessDealType.SwapFee]: "Swap fee",
	[ExnessDealType.AdminFee]: "Admin fee",
	[ExnessDealType.Dividend]: "Dividend",
	[ExnessDealType.ExnessDollar]: "Exness dollar",
};
const isCharge = (deal: LedgerDeal) =>
	deal.type === ExnessDealType.SwapFee || deal.type === ExnessDealType.AdminFee;

const inOrder = (a: LedgerDeal, b: LedgerDeal) => {
	const byTime = Date.parse(a.time) - Date.parse(b.time);
	if (byTime !== 0) return byTime;
	return new Decimal(a.dealId).cmp(b.dealId);
};

const sum = (values: (string | null)[]) =>
	values.reduce((total, value) => total.plus(value ?? 0), new Decimal(0));

/** A commission is always a cost, so its sign does not depend on how Exness writes it. */
const commissionCost = (deal: LedgerDeal) =>
	new Decimal(deal.commission ?? 0).abs().negated();

/**
 * Charges that wait for a close. A partial close takes its share by volume, and
 * the last close takes the rest, so the legs add up to what Exness charged.
 */
class ChargePool {
	private commission = new Decimal(0);
	private swap = new Decimal(0);

	constructor(private volume: Decimal) {}

	add(deal: LedgerDeal) {
		if (isCharge(deal)) this.swap = this.swap.plus(deal.profit);
		else this.commission = this.commission.plus(commissionCost(deal));
	}

	take(volume: Decimal) {
		const isLast = volume.gte(this.volume);
		const share = (total: Decimal) =>
			isLast ? total : total.times(volume).div(this.volume).toDecimalPlaces(2);
		const taken = {
			commission: share(this.commission),
			swap: share(this.swap),
		};
		this.commission = this.commission.minus(taken.commission);
		this.swap = this.swap.minus(taken.swap);
		this.volume = this.volume.minus(volume);
		return taken;
	}

	get total() {
		return this.commission.plus(this.swap);
	}
}

function tradeRow(
	accountId: string,
	positionId: string,
	recordId: string,
	values: CsvRow,
): CsvRow {
	return {
		ticket: positionId,
		closing_time_utc: "",
		closing_price: "",
		profit: "",
		commission: "0",
		swap: "0",
		close_reason: "",
		...values,
		[BROKER_RECORD_COLUMN]: `${accountId}:${recordId}`,
	};
}

function openVolume(
	opens: LedgerDeal[],
	closes: LedgerDeal[],
	open: OpenPosition | undefined,
) {
	return opens.length
		? sum(opens.map((deal) => deal.volume))
		: sum([open?.volume ?? null, ...closes.map((deal) => deal.volume)]);
}

function entryValues(
	opening: LedgerDeal | undefined,
	open: OpenPosition | undefined,
	known: KnownEntry | undefined,
): CsvRow {
	return {
		opening_time_utc: opening?.time ?? open?.time ?? known?.time ?? "",
		opening_price: opening?.price ?? open?.openPrice ?? known?.price ?? "",
		[OPENING_STOP_COLUMN]: opening?.stopLoss ?? "",
		[OPENING_TARGET_COLUMN]: opening?.takeProfit ?? "",
	};
}

function closeValues(deal: LedgerDeal, pool: ChargePool): CsvRow {
	const volume = deal.volume ?? "0";
	const charges = pool.take(new Decimal(volume));
	return {
		symbol: deal.symbol ?? "",
		// A sell deal closes a buy position.
		type: deal.direction === "sell" ? "buy" : "sell",
		lots: volume,
		closing_time_utc: deal.time,
		closing_price: deal.price ?? "",
		profit: deal.profit,
		commission: charges.commission.plus(commissionCost(deal)).toFixed(),
		swap: charges.swap.toFixed(),
		close_reason: deal.closeReason ?? "",
	};
}

const openValues = (open: OpenPosition): CsvRow => ({
	symbol: open.symbol,
	type: open.direction,
	lots: open.volume,
});

const openRecordId = (open: OpenPosition) =>
	`position:${open.positionId}:${new Decimal(open.volume).toFixed()}`;

function positionRows(
	accountId: string,
	positionId: string,
	deals: StoredDeal[],
	open: OpenPosition | undefined,
	known: KnownEntry | undefined,
) {
	const opens = deals.filter((deal) => deal.type === ExnessDealType.Open);
	const closes = deals.filter((deal) => deal.type === ExnessDealType.Close);
	const pool = new ChargePool(openVolume(opens, closes, open));
	const entry = entryValues(opens.at(0), open, known);
	const row = (recordId: string, values: CsvRow) =>
		tradeRow(accountId, positionId, recordId, { ...entry, ...values });
	const lastClose = open ? undefined : closes.at(-1);
	// A charge after the last close, or one that Exness recorded after a sync had
	// already read a later close. That close is in the journal without it.
	const isLate = (deal: StoredDeal) =>
		(lastClose !== undefined && inOrder(deal, lastClose) > 0) ||
		(isCharge(deal) &&
			closes.some(
				(close) => inOrder(deal, close) < 0 && close.storedAt < deal.storedAt,
			));

	const trades: CsvRow[] = [];
	const late: StoredDeal[] = [];
	for (const deal of deals) {
		if (deal.type === ExnessDealType.Close)
			trades.push(row(deal.dealId, closeValues(deal, pool)));
		else if (isLate(deal)) late.push(deal);
		else pool.add(deal);
	}
	if (open) trades.push(row(openRecordId(open), openValues(open)));
	return { trades, late, openCharges: open ? pool.total : new Decimal(0) };
}

function fundingLabel(deal: LedgerDeal) {
	if (deal.type === ExnessDealType.Balance)
		return new Decimal(deal.profit).lt(0) ? "Withdrawal" : "Deposit";
	return FUNDING_LABELS[deal.type] ?? deal.type;
}

function adjustmentRow(accountId: string, deal: LedgerDeal): CsvRow {
	return {
		Symbol: deal.symbol ?? "",
		Type: fundingLabel(deal),
		Lots: deal.volume ?? "",
		"Position ID": deal.positionId ?? "",
		"Adjustment date": deal.time,
		Adjustment: deal.profit,
		[BROKER_RECORD_COLUMN]: `${accountId}:${deal.dealId}`,
	};
}

/**
 * Turns the deals of one Exness account into the rows that the CSV importer
 * reads: one row for each close, one for each open position, and one account
 * entry for each deposit, withdrawal or fee outside a trade.
 */
export function buildExnessRows({
	accountId,
	deals,
	openPositions,
	knownEntries = new Map(),
}: {
	accountId: string;
	deals: StoredDeal[];
	openPositions: OpenPosition[];
	knownEntries?: Map<string, KnownEntry>;
}): ExnessRows {
	const open = new Map(openPositions.map((item) => [item.positionId, item]));
	const positions = new Map<string, StoredDeal[]>(
		openPositions.map((item) => [item.positionId, []]),
	);
	const entries: LedgerDeal[] = [];
	for (const deal of [...deals].sort(inOrder)) {
		const isTradeDeal =
			deal.type === ExnessDealType.Open ||
			deal.type === ExnessDealType.Close ||
			isCharge(deal);
		if (!isTradeDeal || !deal.positionId) entries.push(deal);
		else
			positions.set(deal.positionId, [
				...(positions.get(deal.positionId) ?? []),
				deal,
			]);
	}
	const trades: CsvRow[] = [];
	let openCharges = new Decimal(0);
	for (const [positionId, group] of positions) {
		const result = positionRows(
			accountId,
			positionId,
			group,
			open.get(positionId),
			knownEntries.get(positionId),
		);
		trades.push(...result.trades);
		entries.push(...result.late);
		openCharges = openCharges.plus(result.openCharges);
	}
	return {
		trades,
		adjustments: entries
			.filter((deal) => !new Decimal(deal.profit).isZero())
			.sort(inOrder)
			.map((deal) => adjustmentRow(accountId, deal)),
		openCharges: openCharges.toFixed(),
	};
}

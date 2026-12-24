import Decimal from "decimal.js";
import {
	loadKnownEntries,
	loadOpenTickets,
	loadPendingDeals,
	readOutsideFees,
	storeDeals,
} from "@/db/broker-deals";
import { savePositionPrices } from "@/db/position-prices";
import {
	type BinanceDeal,
	BinanceDealType,
	type BinancePosition,
	isTradeIncome,
	marketKey,
} from "@/lib/binance-ledger";
import { startingDeals } from "@/lib/binance-positions";
import { buildBinanceRows } from "@/lib/binance-rows";
import { Broker } from "@/lib/broker";
import type { BrokerAccountSnapshot } from "@/lib/broker-connection";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { BROKER_SYNC_SOURCES } from "@/lib/import-record";
import { PriceGap, type PriceReading } from "@/lib/open-position";
import { TradeSide } from "@/lib/trade";
import {
	type BinanceClient,
	createBinanceClient,
	HOUR_MS,
} from "./binance-client";
import type {
	BinanceAccount,
	BinanceFill,
	BinanceIncome,
	BinancePositionRisk,
} from "./binance-schema";
import { BrokerError } from "./broker-error";
import type { BrokerProvider, SyncInput } from "./broker-provider";
import type { HistoryRange } from "./exness-client";
import { importLedger } from "./import-ledger";
import { requireCurrency } from "./require-currency";

const DAY_MS = 24 * HOUR_MS;
/** Binance keeps 3 months. Three months can have only 89 days. */
const HISTORY_MS = 88 * DAY_MS;
/** Reads the last day again, for records that Binance made late. */
const OVERLAP_MS = DAY_MS;
const SHORT_OVERLAP_MS = 60_000;
const POSITION_READS = 3;

/** Stablecoins that JotTrade counts as one US dollar. */
const DOLLAR_ASSETS = new Set([
	"USDT",
	"USDC",
	"FDUSD",
	"BUSD",
	"USD1",
	"BFUSD",
]);
const isDollar = (asset: string) => DOLLAR_ASSETS.has(asset);

/**
 * JotTrade makes trades only for these. A delivery contract (BTCUSDT_270326)
 * can settle without a trade, so its profit and fees become account entries.
 */
const isTradeSymbol = (symbol: string) => !symbol.includes("_");

const EMPTY = {
	commission: null,
	stopLoss: null,
	takeProfit: null,
	closeReason: null,
};

const fillDeal = (fill: BinanceFill): BinanceDeal => ({
	...EMPTY,
	dealId: `fill:${fill.symbol}:${fill.id}`,
	positionId: fill.symbol,
	type: BinanceDealType.Fill,
	time: fill.time,
	direction: fill.side === "BUY" ? "buy" : "sell",
	symbol: fill.symbol,
	volume: fill.qty,
	price: fill.price,
	profit: fill.realizedPnl,
	positionSide: fill.positionSide,
	tradeId: String(fill.id),
	isOutsideBalance: false,
});

const incomeDeal = (item: BinanceIncome, amount: string): BinanceDeal => ({
	...EMPTY,
	// Binance makes a transaction ID unique only within one income type.
	dealId: [
		item.incomeType,
		item.tranId,
		item.asset,
		item.symbol,
		item.tradeId,
	].join(":"),
	positionId: item.symbol || null,
	type: item.incomeType,
	time: item.time,
	direction: null,
	symbol: item.symbol || null,
	volume: null,
	price: null,
	profit: amount,
	positionSide: null,
	tradeId: item.tradeId || null,
	isOutsideBalance: !isDollar(item.asset),
});

/** Fees paid in BNB, in dollars at the price of their hour. */
async function outsideFees(client: BinanceClient, income: BinanceIncome[]) {
	const fees = income.filter(
		(item) =>
			item.incomeType === BinanceDealType.Commission && !isDollar(item.asset),
	);
	const deals: BinanceDeal[] = [];
	for (const asset of new Set(fees.map((item) => item.asset))) {
		const items = fees.filter((item) => item.asset === asset);
		const times = items
			.map((item) => Date.parse(item.time))
			.sort((a, b) => a - b);
		// Usually there is only one asset, BNB.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		const prices = await client.hourlyPrices(asset, {
			from: new Date(times[0]),
			to: new Date(times[times.length - 1]),
		});
		for (const item of items) {
			const hour = Math.floor(Date.parse(item.time) / HOUR_MS) * HOUR_MS;
			const price = prices.get(hour);
			if (!price)
				throw new BrokerError(
					`JotTrade cannot find the price of ${asset} for a fee. Try again in a few minutes.`,
				);
			deals.push(
				incomeDeal(
					item,
					new Decimal(item.income).times(price).toDecimalPlaces(8).toFixed(),
				),
			);
		}
	}
	return deals;
}

async function pullDeals(
	client: BinanceClient,
	connectionId: number,
	range: HistoryRange,
	positions: BinancePosition[],
) {
	const income = await client.income(range);
	const deals = [
		...income
			.filter((item) => isDollar(item.asset))
			.map((item) => incomeDeal(item, item.income)),
		...(await outsideFees(client, income)),
	];
	// Binance lists trades for one symbol only. The income shows which symbols
	// had a trade; a trade without a fee shows in the open positions.
	const symbols = new Set([
		...deals.flatMap((deal) =>
			isTradeIncome(deal) && deal.symbol && isTradeSymbol(deal.symbol)
				? [deal.symbol]
				: [],
		),
		...positions.map((position) => position.symbol),
	]);
	for (const symbol of symbols) {
		// One symbol at a time: the request weight limits how fast this can go.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		const fills = await client.fills(symbol, range);
		deals.push(
			...fills.filter((fill) => isDollar(fill.marginAsset)).map(fillDeal),
		);
	}
	await storeDeals(connectionId, deals);
}

type PricedPosition = BinancePosition & { reading: PriceReading };

function gapOf(price: string | null, result: string | null) {
	if (!price) return PriceGap.NotReturned;
	return result ? null : PriceGap.NoResult;
}

/** Binance gives the unrealized profit in the margin asset, which is a dollar here. */
function toReading(
	{ markPrice, unRealizedProfit }: BinancePositionRisk,
	readAt: Date,
): PriceReading {
	const price = Number(markPrice) > 0 ? markPrice : null;
	return {
		price: price && new Decimal(price).toFixed(),
		floatingResult:
			price && unRealizedProfit && new Decimal(unRealizedProfit).toFixed(),
		gap: gapOf(price, unRealizedProfit),
		readAt,
	};
}

async function readPositions(client: BinanceClient): Promise<PricedPosition[]> {
	const positions = await client.positions();
	const readAt = new Date();
	return positions
		.filter(
			(item) =>
				Number(item.positionAmt) !== 0 &&
				isDollar(item.marginAsset) &&
				isTradeSymbol(item.symbol),
		)
		.map((item) => ({
			symbol: item.symbol,
			positionSide: item.positionSide,
			amount: item.positionAmt,
			entryPrice: item.entryPrice,
			reading: toReading(item, readAt),
		}));
}

const fingerprint = (positions: BinancePosition[]) =>
	JSON.stringify(
		positions
			.map((item) => [item.symbol, item.positionSide, item.amount].join(":"))
			.sort(),
	);

function firstMoment({ syncedThrough }: SyncInput["connection"], now: number) {
	const oldest = now - HISTORY_MS;
	if (!syncedThrough) return oldest;
	if (syncedThrough.getTime() < oldest)
		throw new BrokerError(
			"The last sync was almost 3 months ago, and Binance deletes older history. Disconnect this account, then connect it again.",
		);
	return Math.max(oldest, syncedThrough.getTime() - OVERLAP_MS);
}

/** Copies new records to the ledger, and returns the positions that they lead to. */
async function pullUntilStable(
	client: BinanceClient,
	connection: SyncInput["connection"],
	startedAt: number,
) {
	let positions = await readPositions(client);
	let from = firstMoment(connection, startedAt);
	for (let read = 0; read < POSITION_READS; read++) {
		const to = Date.now();
		// Each read depends on the positions of the one before.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		await pullDeals(
			client,
			connection.id,
			{ from: new Date(from), to: new Date(to) },
			positions,
		);
		const after = await readPositions(client);
		const isStable = fingerprint(after) === fingerprint(positions);
		positions = after;
		if (isStable) return positions;
		from = to - SHORT_OVERLAP_MS;
	}
	// The first sync works out the starting positions, so it cannot use a moving account.
	if (!connection.syncedThrough)
		throw new BrokerError(
			"Your positions changed during the first sync. Try again in a minute.",
		);
	return positions;
}

function accountFigures({ assets }: BinanceAccount) {
	const dollars = assets.filter((item) => isDollar(item.asset));
	const sum = (field: "walletBalance" | "marginBalance" | "initialMargin") =>
		Decimal.sum(0, ...dollars.map((item) => item[field])).toFixed();
	return {
		balance: sum("walletBalance"),
		equity: sum("marginBalance"),
		usedMargin: sum("initialMargin"),
	};
}

/** After a reconnect, an old position keeps the trade that the journal already has. */
async function findStarts(
	{ id, userId, portfolioId }: SyncInput["connection"],
	ledger: BinanceDeal[],
	positions: BinancePosition[],
	startedAt: number,
) {
	const tickets = await loadOpenTickets(
		userId,
		portfolioId,
		BROKER_SYNC_SOURCES[Broker.Binance],
	);
	return startingDeals(
		ledger,
		positions,
		new Date(startedAt).toISOString(),
		(symbol, positionSide, isLong) =>
			tickets.get(`${symbol}:${isLong ? TradeSide.Long : TradeSide.Short}`) ??
			`start:${id}:${symbol}:${positionSide}`,
	);
}

async function syncBinance({
	connection,
	key,
	startedAt,
	reportingCurrency,
}: SyncInput) {
	requireCurrency("Binance", DEFAULT_CURRENCY, reportingCurrency);
	const client = createBinanceClient(key);
	const positions = await pullUntilStable(client, connection, startedAt);
	const [account, ledger] = await Promise.all([
		client.account(),
		loadPendingDeals<BinanceDeal>(
			connection.id,
			positions.map((position) => position.symbol),
		),
	]);
	const starts = connection.syncedThrough
		? []
		: await findStarts(connection, ledger, positions, startedAt);
	await storeDeals(connection.id, starts);
	const known = new Set(ledger.map((deal) => deal.dealId));
	const deals = [
		...ledger,
		...starts
			.filter((deal) => !known.has(deal.dealId))
			.map((deal) => ({ ...deal, storedAt: startedAt, isProcessed: false })),
	];
	const { heldDealIds, unexplained, openCharges, openTickets, ...rows } =
		buildBinanceRows({
			accountId: connection.externalAccountId,
			deals,
			positions,
			knownEntries: await loadKnownEntries(
				connection.userId,
				connection.portfolioId,
				deals.flatMap((deal) =>
					deal.type === BinanceDealType.Start ? [deal.dealId] : [],
				),
			),
			now: startedAt,
		});
	const counts = await importLedger(connection, DEFAULT_CURRENCY, {
		...rows,
		deals,
		heldDealIds,
	});
	await savePositionPrices(
		connection.id,
		DEFAULT_CURRENCY,
		positions.flatMap((position) => {
			const ticket = openTickets.get(marketKey(position));
			return ticket ? [{ ticket, ...position.reading }] : [];
		}),
	);
	if (unexplained.length)
		throw new BrokerError(
			`The ${unexplained.join(", ")} trades do not add up to the position at Binance, so JotTrade did not import them. This can occur when Binance settles a contract. Disconnect this account, then connect it again.`,
		);
	const snapshot: BrokerAccountSnapshot = {
		...accountFigures(account),
		name: "Binance Futures",
		type: "USD-M Futures",
		isDemo: false,
		currency: DEFAULT_CURRENCY,
		leverage: null,
		openPositions: positions.length,
		openCharges,
		outsideFees: await readOutsideFees(connection.id),
		capturedAt: new Date().toISOString(),
	};
	return { counts, account: snapshot };
}

export const binanceProvider: BrokerProvider = {
	async identify(key) {
		return {
			externalAccountId: await createBinanceClient(key).accountId(),
			name: "Binance Futures",
			isDemo: false,
			currency: DEFAULT_CURRENCY,
		};
	},
	sync: syncBinance,
};

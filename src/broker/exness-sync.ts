import type { BrokerConnection } from "@/db/broker-connections";
import {
	loadKnownEntries,
	loadPendingDeals,
	storeDeals,
} from "@/db/broker-deals";
import { savePositionPrices } from "@/db/position-prices";
import type { LedgerDeal } from "@/lib/broker-ledger";
import { buildExnessRows } from "@/lib/exness-rows";
import { PriceGap } from "@/lib/open-position";
import type { BrokerProvider, SyncInput } from "./broker-provider";
import {
	createExnessClient,
	type ExnessClient,
	type HistoryRange,
} from "./exness-client";
import type { ExnessDeal, ExnessOrder } from "./exness-schema";
import { importLedger } from "./import-ledger";
import { requireCurrency } from "./require-currency";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
/** Exness measures the oldest allowed time when the request arrives. */
const AGE_MARGIN_MS = 10 * MINUTE_MS;
/** Reads the last day again, for deals that Exness recorded late. */
const OVERLAP_MS = DAY_MS;

function toLedgerDeal(
	{ deal, event_time }: ExnessDeal,
	order: ExnessOrder | undefined,
): LedgerDeal {
	return {
		dealId: deal.deal_id,
		positionId: deal.position_id ?? null,
		type: deal.type,
		time: event_time,
		direction: deal.direction ?? null,
		symbol: deal.instrument ?? null,
		volume: deal.volume ?? null,
		price: deal.price ?? null,
		profit: deal.profit?.amount ?? "0",
		commission: deal.commission ?? null,
		stopLoss: order?.stop_loss_price ?? null,
		takeProfit: order?.take_profit_price ?? null,
		closeReason: order?.reason ?? null,
	};
}

async function pullWindow(
	client: ExnessClient,
	connectionId: number,
	range: HistoryRange,
) {
	const deals: ExnessDeal[] = [];
	for await (const page of client.deals(range)) deals.push(...page.items);
	const orders = new Map<string, ExnessOrder>();
	if (deals.some((item) => item.deal.order_id))
		for await (const page of client.orders(range))
			for (const { order } of page.items) orders.set(order.order_id, order);
	await storeDeals(
		connectionId,
		deals.map((item) =>
			toLedgerDeal(item, orders.get(item.deal.order_id ?? "")),
		),
	);
}

/** Copies new deals to the ledger. The first sync takes all history that Exness offers. */
async function pullDeals(
	client: ExnessClient,
	connection: BrokerConnection,
	now: number,
) {
	const days = await client.historyDays();
	const oldest = now - days.age * DAY_MS + AGE_MARGIN_MS;
	const resume = (connection.syncedThrough?.getTime() ?? 0) - OVERLAP_MS;
	for (
		let from = Math.max(oldest, resume);
		from < now;
		from += days.range * DAY_MS
	)
		// One window at a time: Exness allows two history requests per second.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		await pullWindow(client, connection.id, {
			from: new Date(from),
			to: new Date(Math.min(from + days.range * DAY_MS, now)),
		});
}

async function syncExness({
	connection,
	key,
	startedAt,
	reportingCurrency,
}: SyncInput) {
	const client = createExnessClient(key, connection.externalAccountId);
	const account = await client.account();
	const { currency } = account.settings;
	requireCurrency("Exness", currency, reportingCurrency);
	// Deals first. A position that closes between the two reads then stays open
	// until the next sync, and is never both open and closed.
	await pullDeals(client, connection, startedAt);
	const snapshot = await client.snapshot();
	const readAt = new Date();
	const openPositions = snapshot.positions.map((position) => ({
		positionId: position.position_id,
		direction: position.direction,
		symbol: position.instrument,
		volume: position.volume,
		openPrice: position.open_price ?? null,
		time: position.create_time,
	}));
	const deals = await loadPendingDeals(
		connection.id,
		openPositions.map((position) => position.positionId),
	);
	const { openCharges, ...rows } = buildExnessRows({
		accountId: connection.externalAccountId,
		deals,
		openPositions,
		knownEntries: await loadKnownEntries(
			connection.userId,
			connection.portfolioId,
			[...new Set(deals.flatMap((deal) => deal.positionId ?? []))],
		),
	});
	const counts = await importLedger(connection, currency, {
		...rows,
		deals,
		readContract: client.conditions,
	});
	await savePositionPrices(
		connection.id,
		currency,
		openPositions.map(({ positionId }) => ({
			ticket: positionId,
			price: null,
			floatingResult: null,
			gap: PriceGap.Unsupported,
			readAt,
		})),
	);
	return {
		counts,
		account: {
			name: account.account_name || account.account_id,
			type: account.account_type,
			isDemo: account.is_demo,
			currency,
			leverage: account.settings.leverage ?? null,
			balance: snapshot.account_state.balance,
			equity: snapshot.account_state.equity,
			usedMargin: snapshot.account_state.used_margin,
			openPositions: snapshot.positions.length,
			openCharges,
			capturedAt: new Date().toISOString(),
		},
	};
}

export const exnessProvider: BrokerProvider = {
	async identify(key, accountId) {
		const account = await createExnessClient(key, accountId).account();
		return {
			externalAccountId: accountId,
			name: account.account_name || `Exness ${accountId}`,
			isDemo: account.is_demo,
			currency: account.settings.currency,
		};
	},
	sync: syncExness,
};

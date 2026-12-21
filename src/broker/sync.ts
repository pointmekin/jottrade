import {
	type BrokerConnection,
	claimSync,
	finishSync,
} from "@/db/broker-connections";
import { storeDeals } from "@/db/broker-deals";
import { requireOwnedPortfolio } from "@/db/portfolios";
import type { BrokerSyncResult } from "@/lib/broker-connection";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import type { LedgerDeal } from "@/lib/exness-rows";
import { credentialScope, decryptBrokerKey } from "./credentials";
import {
	createExnessClient,
	type ExnessClient,
	ExnessError,
	type HistoryRange,
} from "./exness-client";
import type { ExnessDeal, ExnessOrder } from "./exness-schema";
import { importLedger } from "./import-ledger";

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

async function runSync(connection: BrokerConnection) {
	const key = decryptBrokerKey(
		connection.encryptedKey,
		credentialScope(connection.userId, connection.externalAccountId),
	);
	if (!key)
		throw new ExnessError(
			"JotTrade cannot read the saved key any more. Enter it again.",
			true,
		);
	const startedAt = Date.now();
	const client = createExnessClient(key, connection.externalAccountId);
	const account = await client.account();
	const { currency } = account.settings;
	const portfolio = await requireOwnedPortfolio(
		connection.userId,
		connection.portfolioId,
	);
	const reportingCurrency = portfolio.currency ?? DEFAULT_CURRENCY;
	if (reportingCurrency !== currency)
		throw new ExnessError(
			`The Exness account is in ${currency} and this JotTrade account is in ${reportingCurrency}. Set the reporting currency back to ${currency}.`,
		);
	// Deals first. A position that closes between the two reads then stays open
	// until the next sync, and is never both open and closed.
	await pullDeals(client, connection, startedAt);
	const snapshot = await client.snapshot();
	const { openCharges, ...counts } = await importLedger(
		connection,
		currency,
		snapshot.positions.map((position) => ({
			positionId: position.position_id,
			direction: position.direction,
			symbol: position.instrument,
			volume: position.volume,
			openPrice: position.open_price ?? null,
			time: position.create_time,
		})),
		client,
	);
	await finishSync(connection.id, {
		syncedThrough: new Date(startedAt),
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
	});
	return counts;
}

const INTERNAL_ERROR =
	"The sync stopped because of a problem in JotTrade. Try again.";

/** Syncs one connection. The caller checks who owns it. A failure is in the result and on the connection. */
export async function syncConnection(
	connectionId: number,
): Promise<BrokerSyncResult> {
	const empty = { connectionId, trades: 0, accountEntries: 0, needsReview: 0 };
	const connection = await claimSync(connectionId);
	if (!connection)
		return { ...empty, error: "A sync of this account already runs." };
	try {
		return { ...empty, ...(await runSync(connection)), error: null };
	} catch (error) {
		const isKnown = error instanceof ExnessError;
		if (!isKnown)
			// The cause has no query parameters, so no account data goes to the log.
			console.error(
				`Broker sync ${connectionId} failed`,
				error instanceof Error ? (error.cause ?? error.name) : "",
			);
		const message = isKnown ? error.message : INTERNAL_ERROR;
		await finishSync(connectionId, {
			error: message,
			isKeyProblem: isKnown && error.isKeyProblem,
		});
		return { ...empty, error: message };
	}
}

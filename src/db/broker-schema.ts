import {
	index,
	integer,
	jsonb,
	numeric,
	pgTable,
	primaryKey,
	serial,
	text,
	timestamp,
	uniqueIndex,
} from "drizzle-orm/pg-core";
import { Broker } from "@/lib/broker";
import {
	type BrokerAccountSnapshot,
	BrokerConnectionStatus,
} from "@/lib/broker-connection";
import type { LedgerDeal } from "@/lib/broker-ledger";
import type { PriceGap } from "@/lib/open-position";
import type { Candle } from "@/lib/trade-candles";
import { portfolios, trades, user } from "./trading-schema";

export const brokerConnections = pgTable(
	"broker_connections",
	{
		id: serial("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		portfolioId: integer("portfolio_id")
			.notNull()
			.references(() => portfolios.id, { onDelete: "cascade" }),
		broker: text("broker").$type<Broker>().default(Broker.Exness).notNull(),
		externalAccountId: text("external_account_id").notNull(),
		// AES-256-GCM (src/broker/credentials.ts). Never select it for a response.
		encryptedKey: text("encrypted_key").notNull(),
		keyHint: text("key_hint").notNull(),
		status: text("status")
			.$type<BrokerConnectionStatus>()
			.default(BrokerConnectionStatus.Active)
			.notNull(),
		account: jsonb("account").$type<BrokerAccountSnapshot>(),
		syncedThrough: timestamp("synced_through", { withTimezone: true }),
		lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
		lastError: text("last_error"),
		// A lease, so two tabs or the cron job do not sync one account at the same time.
		syncStartedAt: timestamp("sync_started_at", { withTimezone: true }),
		// No chart reads candles through this connection before this time, so charts leave the rate limit to the sync.
		candlesAfter: timestamp("candles_after", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(t) => [
		uniqueIndex("broker_connections_portfolio_unique").on(t.portfolioId),
		uniqueIndex("broker_connections_user_account_unique").on(
			t.userId,
			t.externalAccountId,
		),
	],
);

// Every deal that a broker returned. Its API keeps 30 days (Exness) or 3 months
// (Binance); this table keeps the opening deal and charges of a position that closes later than that.
export const brokerDeals = pgTable(
	"broker_deals",
	{
		id: serial("id").primaryKey(),
		connectionId: integer("connection_id")
			.notNull()
			.references(() => brokerConnections.id, { onDelete: "cascade" }),
		dealId: text("deal_id").notNull(),
		positionId: text("position_id"),
		deal: jsonb("deal").$type<LedgerDeal>().notNull(),
		// Null until the journal has the deal, or the user decided on it in a review.
		// The deals of one read share this value, so a deal that Exness recorded late is recognizable.
		storedAt: timestamp("stored_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		processedAt: timestamp("processed_at", { withTimezone: true }),
	},
	(t) => [
		uniqueIndex("broker_deals_connection_deal_unique").on(
			t.connectionId,
			t.dealId,
		),
		index("idx_broker_deals_position").on(t.connectionId, t.positionId),
	],
);

// The last price and floating result of each open position. It is a table of its own,
// so no query of the trade history, the statistics, the reviews or an export can count it.
export const brokerPositionPrices = pgTable(
	"broker_position_prices",
	{
		connectionId: integer("connection_id")
			.notNull()
			.references(() => brokerConnections.id, { onDelete: "cascade" }),
		// The `broker_ticket` of the open trade.
		ticket: text("ticket").notNull(),
		price: numeric("price"),
		floatingResult: numeric("floating_result"),
		currency: text("currency").notNull(),
		// Why the price or the floating result is missing.
		gap: text("gap").$type<PriceGap>(),
		readAt: timestamp("read_at", { withTimezone: true }).notNull(),
	},
	(t) => [primaryKey({ columns: [t.connectionId, t.ticket] })],
);

// The candles around one trade. The key is the trade, never the symbol: the prices of a broker
// can differ between accounts, so candles of one account must not show on the trade of another.
export const tradeCandles = pgTable(
	"trade_candles",
	{
		tradeId: integer("trade_id")
			.primaryKey()
			.references(() => trades.id, { onDelete: "cascade" }),
		connectionId: integer("connection_id")
			.notNull()
			.references(() => brokerConnections.id, { onDelete: "cascade" }),
		// What was asked for: instrument, price, size and time. Another request makes the row old.
		request: text("request").notNull(),
		// Null while the first read runs. Empty when the broker has no candles.
		candles: jsonb("candles").$type<Candle[]>(),
		readAt: timestamp("read_at", { withTimezone: true }),
		// Null when the candles are final.
		expiresAt: timestamp("expires_at", { withTimezone: true }),
		// A lease, so two visits at the same time do not both read.
		claimedAt: timestamp("claimed_at", { withTimezone: true }),
	},
	(t) => [index("idx_trade_candles_connection").on(t.connectionId)],
);

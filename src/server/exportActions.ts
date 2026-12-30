import { createServerFn } from "@tanstack/react-start";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { resolveAccounts } from "@/db/account-scope";
import { loadArchiveTables } from "@/db/journal-archive";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { strategies, trades } from "@/db/schema";
import { listOf, tradeOrder } from "@/db/trade-filter";
import { withTags } from "@/db/trade-tags";
import { isAccountGroup } from "@/lib/account-scope";
import { buildArchive } from "@/lib/archive";
import { exportFileName, tradesToCsv } from "@/lib/csv-export";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { sortedTradeFilterSchema } from "@/lib/trade-sort";
import { authMiddleware } from "./auth-middleware";

// A whole row also holds the JSON snapshots, which are most of its size and are not in the file.
const exportColumns = {
	id: trades.id,
	portfolioId: trades.portfolioId,
	symbol: trades.symbol,
	side: trades.side,
	status: trades.status,
	entryDate: trades.entryDate,
	exitDate: trades.exitDate,
	entryPrice: trades.entryPrice,
	exitPrice: trades.exitPrice,
	quantity: trades.quantity,
	fees: trades.fees,
	netPnl: trades.netPnl,
	returnPercent: trades.returnPercent,
	initialStopPrice: trades.initialStopPrice,
	initialTargetPrice: trades.initialTargetPrice,
	initialRiskAmount: trades.initialRiskAmount,
	initialRiskPercent: trades.initialRiskPercent,
	setupId: trades.setupId,
	confidence: trades.confidence,
	mistake: trades.mistake,
	executionRating: trades.executionRating,
	isRatedAfterExit: trades.isRatedAfterExit,
	notes: trades.notes,
	reviewedAt: trades.reviewedAt,
	brokerSource: trades.brokerSource,
	brokerTicket: trades.brokerTicket,
	brokerProfit: trades.brokerProfit,
	brokerCommission: trades.brokerCommission,
	brokerSwap: trades.brokerSwap,
	screenshots: trades.screenshots,
};

export const exportTradesCsv = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(sortedTradeFilterSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const accounts = await resolveAccounts(userId, data);
		const owned = await Promise.all(
			accounts.map(({ portfolioId }) =>
				requireOwnedPortfolio(userId, portfolioId),
			),
		);
		// The trades are read only after the check that each account is the user's.
		// react-doctor-disable-next-line react-doctor/server-sequential-independent-await
		const [rows, strategyRows] = await Promise.all([
			db
				.select(exportColumns)
				.from(trades)
				.where(listOf(userId, accounts))
				.orderBy(...tradeOrder(data, accounts)),
			db
				.select({ id: strategies.id, name: strategies.name })
				.from(strategies)
				.where(eq(strategies.userId, userId)),
		]);
		const now = new Date();
		return {
			fileName: exportFileName(
				"trades",
				isAccountGroup(data.portfolioId)
					? `all ${data.portfolioId.currency} accounts`
					: owned[0].name,
				now,
				"csv",
			),
			csv: tradesToCsv(await withTags(userId, rows), {
				accounts: new Map(
					owned.map(({ id, name, currency }) => [
						id,
						{ name, currency: currency ?? DEFAULT_CURRENCY },
					]),
				),
				strategyNames: new Map(
					strategyRows.map((strategy) => [strategy.id, strategy.name]),
				),
			}),
			rowCount: rows.length,
		};
	});

export const exportArchive = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		const { userId } = context;
		const now = new Date();
		const archive = buildArchive(await loadArchiveTables(userId), now);
		return {
			fileName: exportFileName("archive", null, now, "json"),
			json: JSON.stringify(archive),
			counts: archive.counts,
		};
	});

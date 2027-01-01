import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { loadOpenRisk } from "@/db/open-risk";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { loadRuleHistory } from "@/db/risk-rule-compliance";
import { loadRuleContext } from "@/db/risk-rule-context";
import { loadSavedSymbols } from "@/db/saved-symbols";
import { brokerConnections } from "@/db/schema";
import { formatMoney } from "@/lib/currency";
import { evaluatePlannedTrade, type PlannedTrade } from "@/lib/planned-trade";
import { hasPropLimits, overallFacts } from "@/lib/prop-limits";
import { accountClock, UTC_DAY } from "@/lib/trading-day";

/** Null for an account without a broker. `lastSyncedAt` is null before the first sync. */
async function loadLastSync(userId: string, portfolioId: number) {
	const [connection] = await db
		.select({ lastSyncedAt: brokerConnections.lastSyncedAt })
		.from(brokerConnections)
		.where(
			and(
				eq(brokerConnections.userId, userId),
				eq(brokerConnections.portfolioId, portfolioId),
			),
		);
	if (!connection) return null;
	return { lastSyncedAt: connection.lastSyncedAt?.toISOString() ?? null };
}

/** What "Log trade" says about a trade that is not saved. It only reads. */
export async function checkPlannedTrade(
	userId: string,
	portfolioId: number,
	plan: PlannedTrade,
	now = new Date(),
) {
	const account = await requireOwnedPortfolio(userId, portfolioId);
	const [context, openTrades, savedSymbols, history, sync] = await Promise.all([
		loadRuleContext(userId, portfolioId, now),
		loadOpenRisk(userId, portfolioId),
		loadSavedSymbols(userId),
		hasPropLimits(account) ? loadRuleHistory(userId, portfolioId) : null,
		loadLastSync(userId, portfolioId),
	]);
	// An account with a limit that moves always has a time zone: see `updateAccount`.
	const clock = accountClock({
		timezone: account.reviewTimezone ?? UTC_DAY.timeZone,
		dayEndsAt: account.dayEndsAt,
	});
	const overall =
		history && overallFacts(account, history.trades, { clock, now });
	return {
		account: { id: account.id, name: account.name },
		...evaluatePlannedTrade(
			plan,
			{ context, openTrades, overall, savedSymbols },
			now,
			formatMoney,
		),
		/** Null for an account without a broker. */
		sync,
	};
}

export type PlannedTradeCheck = Awaited<ReturnType<typeof checkPlannedTrade>>;

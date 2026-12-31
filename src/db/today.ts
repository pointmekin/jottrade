import { requireOwnedPortfolio } from "@/db/portfolios";
import { readOpenPrices } from "@/db/position-prices";
import { loadRuleHistory } from "@/db/risk-rule-compliance";
import { evaluateHomeToday } from "@/lib/home-today";
import { accountClock } from "@/lib/trading-day";

/** Live, for the whole account. `timeZone` decides the day of an account without rules and without a review timezone. */
export async function loadToday(
	userId: string,
	portfolioId: number,
	timeZone: string,
) {
	const [account, history, prices] = await Promise.all([
		requireOwnedPortfolio(userId, portfolioId),
		loadRuleHistory(userId, portfolioId),
		readOpenPrices(userId, portfolioId),
	]);
	return evaluateHomeToday(history, [...prices.values()], {
		clock: accountClock({
			timezone: account.reviewTimezone ?? timeZone,
			dayEndsAt: account.dayEndsAt,
		}),
		now: new Date(),
		limits: account,
	});
}

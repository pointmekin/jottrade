import { useReviewPreferences } from "@/components/reviews/review-preferences";
import { useAccounts } from "@/hooks/use-accounts";
import {
	accountClock,
	type DayClock,
	tradingDay,
	tradingDayStart,
} from "@/lib/trading-day";

/**
 * Which days of the list can link to a daily review. A review counts on the trading day of the account, in its
 * time zone. A day that starts at another moment there would open a review with other trades.
 */
export function useReviewLink(clock: DayClock) {
	const { activeAccount } = useAccounts();
	const { data: preferences } = useReviewPreferences();
	if (!activeAccount || !preferences) return undefined;
	// Until the trader chooses a time zone, Reviews offers the one of the browser.
	const reviewDay = accountClock({
		timezone: preferences.timezone ?? clock.timeZone,
		dayEndsAt: preferences.dayEndsAt,
	});
	const today = tradingDay(new Date(), reviewDay);
	return {
		portfolioId: activeAccount.id,
		isPastDay: (day: string) =>
			day < today &&
			tradingDayStart(day, reviewDay).getTime() ===
				tradingDayStart(day, clock).getTime(),
	};
}

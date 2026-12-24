import { useReviewPreferences } from "@/components/reviews/review-preferences";
import { useAccounts } from "@/hooks/use-accounts";
import { toDayKey, zonedDayStart } from "@/lib/date";

/**
 * Which days of the list can link to a daily review. A review counts its day in the time zone of
 * the account. A day that starts at another moment there would open a review with other trades.
 */
export function useReviewLink(timeZone: string) {
	const { activeAccount } = useAccounts();
	const { data: preferences } = useReviewPreferences();
	if (!activeAccount || !preferences) return undefined;
	// Until the trader chooses a time zone, Reviews offers the one of the browser.
	const timezone = preferences.timezone ?? timeZone;
	const today = toDayKey(new Date(), timezone);
	return {
		portfolioId: activeAccount.id,
		isPastDay: (day: string) =>
			day < today &&
			zonedDayStart(day, timezone).getTime() ===
				zonedDayStart(day, timeZone).getTime(),
	};
}

import { useQuery } from "@tanstack/react-query";
import { zonedDayBounds } from "@/lib/date";
import { QueryKey } from "@/lib/query-keys";
import type { ReviewWindow } from "@/lib/review";
import { getRuleCompliance } from "@/server/riskRuleActions";

/** The rule compliance of a review window as it is today. The saved snapshot does not include it. */
export function useReviewRules(portfolioId: number, window: ReviewWindow) {
	const bounds = zonedDayBounds(
		window.periodStart,
		window.periodEndExclusive,
		window.timezoneSnapshot,
	);
	const scope = { portfolioId, timeZone: window.timezoneSnapshot, ...bounds };
	const query = useQuery({
		queryKey: [QueryKey.RuleCompliance, scope],
		queryFn: () => getRuleCompliance({ data: scope }),
	});
	return { bounds, query };
}

import { useQuery } from "@tanstack/react-query";
import { QueryKey } from "@/lib/query-keys";
import { type ReviewWindow, reviewClock } from "@/lib/review";
import { tradingDayBounds } from "@/lib/trading-day";
import { getRuleCompliance } from "@/server/riskRuleActions";

/** The rule compliance of a review window as it is today. The saved snapshot does not include it. */
export function useReviewRules(portfolioId: number, window: ReviewWindow) {
	const clock = reviewClock(window);
	const bounds = tradingDayBounds(
		window.periodStart,
		window.periodEndExclusive,
		clock,
	);
	const scope = { portfolioId, ...clock, ...bounds };
	const query = useQuery({
		queryKey: [QueryKey.RuleCompliance, scope],
		queryFn: () => getRuleCompliance({ data: scope }),
	});
	return { bounds, query };
}

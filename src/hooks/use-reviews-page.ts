import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useReviewPreferences } from "@/components/reviews/review-preferences";
import { useAccounts } from "@/hooks/use-accounts";
import { reviewPeriodKey } from "@/hooks/use-review-editor";
import { useReviewList } from "@/hooks/use-review-list";
import { useReviewRouteAccount } from "@/hooks/use-review-route-account";
import { authClient } from "@/lib/auth-client";
import type { ReviewKind } from "@/lib/review";
import { rowOfReview } from "@/lib/review-list";
import { reviewPeriod } from "@/lib/review-period";
import { accountClock, tradingDay } from "@/lib/trading-day";
import { getReviewPeriod } from "@/server/reviewActions";

const route = getRouteApi("/_authenticated/reviews");

/** The day or week in the address, its review, and the list around it. */
export function useReviewsPage() {
	const { activeAccount } = useAccounts();
	const { data: session } = authClient.useSession();
	const preferences = useReviewPreferences();
	const search = route.useSearch();
	const { kind } = search;
	const navigate = route.useNavigate();
	const isAccountReady = useReviewRouteAccount(search.account);
	const timezone = preferences.data?.timezone;
	const today = tradingDay(
		new Date(),
		accountClock({
			timezone: timezone ?? "UTC",
			dayEndsAt: preferences.data?.dayEndsAt,
		}),
	);
	const selectedDay = search.day ?? search.start ?? today;
	const period = reviewPeriod(
		search.start ?? selectedDay,
		kind,
		preferences.data?.weekStartsOn ?? 1,
	);
	const start = search.start ?? period.periodStart;
	const portfolioId = activeAccount?.id;
	const userId = session?.user.id;
	const isReady =
		!!userId && portfolioId !== undefined && !!timezone && isAccountReady;
	const query = useQuery({
		queryKey: reviewPeriodKey({ userId, portfolioId, kind }, start),
		queryFn: () =>
			getReviewPeriod({
				data: { portfolioId: portfolioId as number, kind, start },
			}),
		enabled: isReady,
	});
	const { query: list, lastDay } = useReviewList(search, kind, isReady);
	const chosen = query.data
		? rowOfReview(query.data, today)
		: {
				start,
				endExclusive: period.periodEndExclusive,
				netPnl: null,
				isDue: false,
			};
	const handleOpenReview = (nextKind: ReviewKind, day: string) => {
		void navigate({
			search: (previous) => ({
				...previous,
				kind: nextKind,
				day,
				start: undefined,
				account: portfolioId,
			}),
			resetScroll: false,
		});
	};
	return {
		userId,
		portfolioId,
		isAccountReady,
		search,
		navigate,
		preferences,
		timezone,
		today,
		selectedDay,
		chosen,
		query,
		list,
		lastDay,
		handleOpenReview,
	};
}

/** Not in the route file: a `typeof` of the hook there keeps the whole page in the first script of the site. */
export type ReviewsPageState = ReturnType<typeof useReviewsPage>;

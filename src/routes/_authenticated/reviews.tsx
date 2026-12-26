import { useQuery } from "@tanstack/react-query";
import { createFileRoute, retainSearchParams } from "@tanstack/react-router";
import { NotebookPen } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { AccountRequired } from "@/components/account/account-required";
import { AppPageHeader } from "@/components/app-page-header";
import { CatchUpEntry } from "@/components/catch-up/catch-up-entry";
import { FirstTradeEmptyState } from "@/components/onboarding/first-trade-empty-state";
import { PeriodStrip } from "@/components/period/period-strip";
import { ReviewDueNotice } from "@/components/reviews/review-due-notice";
import { ReviewEditor } from "@/components/reviews/review-editor";
import { ReviewHeading } from "@/components/reviews/review-heading";
import {
	ReviewList,
	ReviewQueueButton,
} from "@/components/reviews/review-list";
import {
	ReviewPreferences,
	useReviewPreferences,
} from "@/components/reviews/review-preferences";
import { ReviewTradeQueue } from "@/components/reviews/review-trade-queue";
import { ReviewsSkeleton } from "@/components/reviews/reviews-skeleton";
import { Button } from "@/components/ui/button";
import {
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
} from "@/components/ui/sheet";
import { useAccounts } from "@/hooks/use-accounts";
import { useOnboarding } from "@/hooks/use-onboarding";
import { type Review, reviewPeriodKey } from "@/hooks/use-review-editor";
import { useReviewList } from "@/hooks/use-review-list";
import { useReviewRouteAccount } from "@/hooks/use-review-route-account";
import { authClient } from "@/lib/auth-client";
import { scopeSearchSchema, toPeriodSearch } from "@/lib/journal-search";
import { pageTitle } from "@/lib/page-title";
import { ReviewKind, ReviewStatus } from "@/lib/review";
import { neighbourStart, rowOfReview } from "@/lib/review-list";
import {
	reviewDaySchema,
	reviewHeading,
	reviewPeriod,
	shiftReviewDay,
} from "@/lib/review-period";
import { accountClock, tradingDay } from "@/lib/trading-day";
import { cn } from "@/lib/utils";
import { getReviewPeriod } from "@/server/reviewActions";

const periodSearchSchema = scopeSearchSchema.pick({
	period: true,
	dateFrom: true,
	dateTo: true,
});

export const Route = createFileRoute("/_authenticated/reviews")({
	validateSearch: periodSearchSchema.extend({
		kind: z.enum(ReviewKind).default(ReviewKind.Daily),
		day: reviewDaySchema.optional(),
		start: reviewDaySchema.optional(),
		account: z.number().int().positive().optional(),
	}),
	search: {
		middlewares: [retainSearchParams(periodSearchSchema.keyof().options)],
	},
	head: pageTitle("Reviews"),
	component: ReviewsPage,
});

const Panel = { List: "list", Queue: "queue" } as const;
type Panel = (typeof Panel)[keyof typeof Panel];

/** The day or week in the address, its review, and the list around it. */
function useReviewsPage() {
	const { activeAccount } = useAccounts();
	const { data: session } = authClient.useSession();
	const preferences = useReviewPreferences();
	const search = Route.useSearch();
	const { kind } = search;
	const navigate = Route.useNavigate();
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

type ReviewsPageState = ReturnType<typeof useReviewsPage>;

function RetryAlert({
	message,
	onRetry,
}: {
	message: string;
	onRetry: () => void;
}) {
	return (
		<div
			role="alert"
			className="mx-auto flex w-full max-w-[54rem] flex-wrap items-center justify-between gap-3 text-sm"
		>
			<p>{message}</p>
			<Button variant="outline" size="sm" onClick={onRetry}>
				Try again
			</Button>
		</div>
	);
}

function reviewedState(review: Review | undefined) {
	if (review?.period?.status === ReviewStatus.Complete) return true;
	return review?.sources.trades.length ? false : undefined;
}

function ReviewColumn({
	state,
	onOpenList,
}: {
	state: ReviewsPageState;
	onOpenList: () => void;
}) {
	const {
		userId,
		portfolioId,
		query,
		chosen,
		today,
		selectedDay,
		handleOpenReview,
	} = state;
	const { kind } = state.search;
	return (
		<div className="grid min-w-0 content-start gap-y-0.5">
			<CatchUpEntry className="mx-auto mb-4 w-full max-w-[54rem]" />
			<ReviewHeading
				title={reviewHeading(chosen, today)}
				unit={kind === ReviewKind.Weekly ? "week" : "day"}
				isReviewed={reviewedState(query.data)}
				onOpenList={onOpenList}
				onStep={(direction) =>
					handleOpenReview(
						kind,
						neighbourStart(
							state.list.data ?? [],
							chosen.start,
							direction,
							state.lastDay,
						) ?? shiftReviewDay(selectedDay, kind, direction),
					)
				}
			/>
			{query.data?.sources.trades.length === 0 && !chosen.isDue && (
				<ReviewDueNotice
					rows={state.list.data ?? []}
					kind={kind}
					today={today}
				/>
			)}
			{query.isError && (
				<RetryAlert
					message={query.error.message}
					onRetry={() => query.refetch()}
				/>
			)}
			{query.isPending && <ReviewsSkeleton />}
			{query.data && userId && portfolioId && state.isAccountReady && (
				<ReviewEditor
					key={`${userId}:${portfolioId}:${kind}:${query.data.window.periodStart}`}
					review={query.data}
					userId={userId}
					portfolioId={portfolioId}
					kind={kind}
				/>
			)}
		</div>
	);
}

function ReviewsBody({
	state,
	onOpen,
}: {
	state: ReviewsPageState;
	onOpen: (panel: Panel | undefined) => void;
}) {
	const { hasTrades } = useOnboarding();
	const { preferences } = state;
	if (preferences.isError)
		return (
			<RetryAlert
				message="Review preferences could not be loaded."
				onRetry={() => preferences.refetch()}
			/>
		);
	if (preferences.isPending || hasTrades === undefined)
		return <ReviewsSkeleton />;
	if (!state.timezone)
		return (
			<div className="mx-auto max-w-[54rem] space-y-4">
				<CatchUpEntry />
				<ReviewPreferences />
				<ReviewQueueButton onOpen={() => onOpen(Panel.Queue)} />
			</div>
		);
	if (hasTrades === false)
		return (
			<FirstTradeEmptyState
				icon={NotebookPen}
				title="Reviews start with a trade"
				description="Log a trade, then come back to write a short daily review of what you did."
			/>
		);
	return (
		<div className="grid gap-x-10 md:grid-cols-[11.5rem_minmax(0,1fr)]">
			<div className="sticky top-34 -ml-2 hidden h-[calc(100dvh-11rem)] md:flex">
				<PageList state={state} onOpenQueue={() => onOpen(Panel.Queue)} />
			</div>
			<ReviewColumn state={state} onOpenList={() => onOpen(Panel.List)} />
		</div>
	);
}

function PageList({
	state: {
		list,
		search,
		chosen,
		portfolioId,
		today,
		selectedDay,
		handleOpenReview,
	},
	...actions
}: {
	state: ReviewsPageState;
	onOpenQueue: () => void;
	onChoose?: () => void;
}) {
	return (
		<ReviewList
			key={`${portfolioId}:${search.kind}`}
			query={list}
			kind={search.kind}
			chosen={chosen}
			portfolioId={portfolioId}
			today={today}
			onKindChange={(kind) => handleOpenReview(kind, selectedDay)}
			onDayChange={(day) => handleOpenReview(search.kind, day)}
			{...actions}
		/>
	);
}

function ReviewSheets({
	state,
	panel,
	onOpen,
}: {
	state: ReviewsPageState;
	panel: Panel | undefined;
	onOpen: (panel: Panel | undefined) => void;
}) {
	const isQueue = panel === Panel.Queue;
	return (
		<Sheet
			open={panel !== undefined}
			onOpenChange={(isOpen) => {
				if (!isOpen) onOpen(undefined);
			}}
		>
			<SheetContent className={cn("gap-0", isQueue && "w-full sm:max-w-md")}>
				<SheetHeader>
					<SheetTitle>
						{isQueue ? "Trades to review" : "Choose what to review"}
					</SheetTitle>
					<SheetDescription className="sr-only">
						{isQueue
							? "Trades that you did not review yet."
							: "Your days or weeks with their result."}
					</SheetDescription>
				</SheetHeader>
				<div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-4">
					{isQueue ? (
						<ReviewTradeQueue key={`${state.userId}:${state.portfolioId}`} />
					) : (
						<PageList
							state={state}
							onOpenQueue={() => onOpen(Panel.Queue)}
							onChoose={() => onOpen(undefined)}
						/>
					)}
				</div>
			</SheetContent>
		</Sheet>
	);
}

function ReviewsPage() {
	const state = useReviewsPage();
	const [panel, setPanel] = useState<Panel>();
	const { group } = useAccounts();
	if (group)
		return (
			<div className="app-page">
				<AppPageHeader title="Reviews" />
				<main className="page-frame pt-2">
					<AccountRequired reason="A review belongs to one account.">
						{() => null}
					</AccountRequired>
				</main>
			</div>
		);
	return (
		<div className="app-page">
			<AppPageHeader title="Reviews" />
			<PeriodStrip
				search={state.search}
				onChange={(selection, options) =>
					state.navigate({
						search: (previous) => ({
							...previous,
							...toPeriodSearch(selection),
						}),
						...options,
						resetScroll: false,
					})
				}
			/>
			<main className="page-frame">
				<ReviewsBody state={state} onOpen={setPanel} />
			</main>
			<ReviewSheets state={state} panel={panel} onOpen={setPanel} />
		</div>
	);
}

import { useNavigate, useSearch } from "@tanstack/react-router";
import { CountedAccounts } from "@/components/account/counted-accounts";
import { CatchUpLine } from "@/components/catch-up/catch-up-entry";
import { PeriodStrip } from "@/components/period/period-strip";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/use-accounts";
import { useDayClock } from "@/hooks/use-day-clock";
import { useHeldHeight } from "@/hooks/use-held-height";
import { useHomeScope } from "@/hooks/use-home";
import { useIsTodayFirst } from "@/hooks/use-today";
import type { AccountGroup } from "@/lib/account-group";
import {
	CLEARED_TRADE_FILTERS,
	type ScopeSearch,
	toPeriodSearch,
	toSelection,
} from "@/lib/journal-search";
import { describePeriod, PeriodPreset } from "@/lib/period";
import type { DayClock } from "@/lib/trading-day";
import { FocusRow } from "./focus-row";
import { GroupTodayRow } from "./group-today";
import { LatestTrades } from "./latest-trades";
import { OpenPositions } from "./open-positions";
import { ResultSection } from "./result-section";
import { ScopeNotice } from "./scope-notice";
import { TodayRow } from "./today-row";
import { WorthALook } from "./worth-a-look";

/** "last 90 days" or "Feb 1, 2026 – Feb 28, 2026", after a comma. */
function periodText(search: ScopeSearch, clock: DayClock) {
	const text = describePeriod(toSelection(search), clock);
	return search.period === PeriodPreset.Custom ? text : text.toLowerCase();
}

/** What is true now, in one panel: today, the open trades, and what the trader said they would do. */
function NowPanel({
	group,
	isLead,
}: {
	group: AccountGroup | undefined;
	isLead: boolean;
}) {
	return (
		<div className="flex flex-wrap gap-x-10 gap-y-6 rounded-lg bg-card p-4 *:min-w-56 *:flex-1">
			{group ? (
				<GroupTodayRow group={group} isLead={isLead} />
			) : (
				<TodayRow isLead={isLead} />
			)}
			<OpenPositions />
			{group ? <CountedAccounts isWhole /> : <FocusRow />}
		</div>
	);
}

/** Home of an account with trades. The chosen days come first, until something happens today. */
export function HomeContent() {
	const navigate = useNavigate({ from: "/home" });
	const search = useSearch({ from: "/_authenticated/home" });
	const clock = useDayClock();
	const { group } = useAccounts();
	const { summary, trades, habits } = useHomeScope(search);
	const isTodayFirst = useIsTodayFirst(group);
	const main = useHeldHeight<HTMLElement>(
		summary.isLoading || trades.isLoading || habits.isLoading,
	);
	const now = (
		<NowPanel key="now" group={group} isLead={isTodayFirst === true} />
	);
	const period = (
		<ResultSection
			key="period"
			summary={summary}
			trades={trades}
			period={periodText(search, clock)}
			isLead={isTodayFirst !== true}
		/>
	);
	return (
		<>
			<PeriodStrip
				search={search}
				onChange={(selection, options) =>
					navigate({
						search: (prev) => ({ ...prev, ...toPeriodSearch(selection) }),
						...options,
						resetScroll: false,
					})
				}
			/>
			<main ref={main} className="page-frame space-y-4">
				{summary.data && (
					<ScopeNotice
						summary={summary.data}
						isAllTime={search.period === PeriodPreset.All}
						onClear={() =>
							navigate({
								search: {
									...CLEARED_TRADE_FILTERS,
									...toPeriodSearch({ preset: PeriodPreset.All }),
								},
							})
						}
					/>
				)}
				{isTodayFirst === null && <HomeSkeleton />}
				{isTodayFirst !== null &&
					(isTodayFirst ? [now, period] : [period, now])}
				<CatchUpLine />
				<WorthALook habits={habits} />
				<LatestTrades trades={trades} />
			</main>
		</>
	);
}

const HomeSkeleton = () => (
	<div className="space-y-4">
		<Skeleton className="h-96 w-full rounded-lg" />
		<Skeleton className="h-36 w-full rounded-lg" />
	</div>
);

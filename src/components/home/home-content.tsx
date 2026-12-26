import { useNavigate, useSearch } from "@tanstack/react-router";
import { CountedAccounts } from "@/components/account/counted-accounts";
import { CatchUpLine } from "@/components/catch-up/catch-up-entry";
import { FilterBar, type JournalFilters } from "@/components/journal/FilterBar";
import { PeriodStrip } from "@/components/period/period-strip";
import { useAccounts } from "@/hooks/use-accounts";
import { useHeldHeight } from "@/hooks/use-held-height";
import { useHomeScope } from "@/hooks/use-home";
import { CLEARED_TRADE_FILTERS, toPeriodSearch } from "@/lib/journal-search";
import { PeriodPreset } from "@/lib/period";
import { FocusRow } from "./focus-row";
import { GroupTodayRow } from "./group-today";
import { LatestTrades } from "./latest-trades";
import { OpenPositions } from "./open-positions";
import { ResultSection } from "./result-section";
import { ScopeNotice } from "./scope-notice";
import { TodayRow } from "./today-row";
import { WorthALook } from "./worth-a-look";

const COLUMNS =
	"grid grid-cols-[minmax(0,1fr)] gap-x-10 lg:grid-cols-[minmax(0,1fr)_18.75rem]";

/** Home of an account with trades: today first, then the chosen days. */
export function HomeContent({
	onFiltersChange,
}: {
	onFiltersChange: (filters: JournalFilters) => void;
}) {
	const navigate = useNavigate({ from: "/home" });
	const search = useSearch({ from: "/_authenticated/home" });
	const { group } = useAccounts();
	const { summary, trades, habits } = useHomeScope(search);
	const main = useHeldHeight<HTMLElement>(
		summary.isLoading || trades.isLoading || habits.isLoading,
	);
	return (
		<>
			<div className={`${COLUMNS} gap-y-4 px-4 pt-1 pb-4 md:px-7`}>
				{group ? <GroupTodayRow group={group} /> : <TodayRow />}
				<div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4 empty:hidden">
					{group ? <CountedAccounts isWhole /> : <FocusRow />}
					<CatchUpLine />
				</div>
			</div>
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
			<main ref={main} className="page-frame">
				<FilterBar filters={search} onFiltersChange={onFiltersChange} />
				<div
					className={`${COLUMNS} mt-5 gap-y-10 lg:has-[>:empty]:grid-cols-[minmax(0,1fr)]`}
				>
					<div className="min-w-0">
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
						<ResultSection summary={summary} trades={trades} />
					</div>
					<div className="space-y-10 empty:hidden max-lg:contents">
						<OpenPositions />
						<WorthALook habits={habits} />
					</div>
				</div>
				<LatestTrades trades={trades} />
			</main>
		</>
	);
}

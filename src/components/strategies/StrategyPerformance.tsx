import { useState } from "react";
import { BarTable } from "@/components/insights/bar-table";
import { InsightQuery } from "@/components/insights/insight-query";
import { InsightSection } from "@/components/insights/insight-section";
import { MoreLine } from "@/components/insights/more-line";
import { SpreadChart } from "@/components/insights/spread-chart";
import { TradeRows } from "@/components/insights/trade-rows";
import {
	BreakevenNote,
	WinRateCard,
} from "@/components/insights/win-rate-card";
import { MetricCard } from "@/components/metric-card";
import { ScopeTradesLink } from "@/components/scope-trades-link";
import { useCurrency } from "@/hooks/use-currency";
import { useStrategyPerformance } from "@/hooks/use-insights";
import { useMoney } from "@/hooks/use-money";
import { averageRText, recordText } from "@/lib/insight-text";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
import { LEAD_FIGURE, METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";
import type { StrategyPerformanceResult } from "@/server/strategyActions";
import { StrategyAdherence } from "./strategy-adherence";
import { StrategyConditions } from "./strategy-conditions";

function Figures({
	all,
	avgR,
}: Pick<StrategyPerformanceResult, "all" | "avgR">) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const money = (value: number) =>
		formatMoney(value, currency, { signed: true });
	return (
		<div className="metric-row grid-cols-2 md:grid-cols-3">
			<div className="min-w-0 max-md:col-span-2">
				<p className="text-xs text-muted-foreground">Result</p>
				<p
					className={cn(
						"font-medium",
						LEAD_FIGURE,
						METRIC_TONE_CLASS[toneOf(all.totalPnl)],
					)}
				>
					{money(all.totalPnl)}
				</p>
				<p className="text-xs text-muted-foreground">
					{plural(all.count, "closed trade")}
				</p>
			</div>
			<WinRateCard
				winRate={all.winRate}
				neededWinRate={all.neededWinRate}
				wins={all.wins}
				losses={all.losses}
				breakeven={all.breakeven}
				sub={
					all.winRate === null
						? "No win or loss yet"
						: recordText(all.wins, all.losses, all.breakeven)
				}
				definition="Wins over wins plus losses. Breakeven trades are left out of both."
			/>
			<MetricCard
				label="Average trade"
				value={money(all.avgPnl)}
				sub={
					avgR === null ? "No trade has an R" : `Average ${averageRText(avgR)}`
				}
			/>
		</div>
	);
}

function MorePerformance({
	strategyId,
	data,
}: {
	strategyId: number;
	data: StrategyPerformanceResult;
}) {
	return (
		<>
			<StrategyAdherence strategyId={strategyId} performance={data} />
			<SpreadChart bars={data.spread} closedTrades={data.all.count} />
			<InsightSection title="Symbols">
				<BarTable
					label="Result by symbol"
					groupHead="Symbol"
					rows={data.bySymbol}
					searchOf={(key) => ({
						...drillDownSearch(ChartGroup.Symbol, key),
						setupId: String(strategyId),
					})}
				/>
			</InsightSection>
		</>
	);
}

/** One strategy in the period and the filters of the page. */
export function StrategyPerformance({ strategyId }: { strategyId: number }) {
	const query = useStrategyPerformance(strategyId);
	const [isOpen, setIsOpen] = useState(false);
	return (
		<InsightQuery query={query} name="strategy">
			{(data) => {
				const { all, conditions, latest } = data;
				const search = { setupId: String(strategyId) };
				return (
					<div className="space-y-4">
						{all.count > 0 ? (
							<section
								aria-label="Key numbers"
								className="space-y-3 rounded-lg bg-card p-4"
							>
								<Figures all={all} avgR={data.avgR} />
								<BreakevenNote />
							</section>
						) : (
							<p className="text-sm text-muted-foreground">
								No closed trades use this strategy in these days and filters.
							</p>
						)}
						<InsightSection title="Conditions">
							<StrategyConditions
								conditions={conditions}
								closedTrades={all.count}
							/>
						</InsightSection>
						{all.count > 0 && (
							<>
								<InsightSection
									title="Latest trades with it"
									actions={
										<span className="text-xs text-muted-foreground">
											<ScopeTradesLink search={search}>
												{all.count === 1
													? "Open the trade in Trades"
													: `All ${all.count} trades`}
											</ScopeTradesLink>
										</span>
									}
								>
									<TradeRows
										label={`The latest ${plural(latest.length, "trade")}`}
										trades={latest}
										search={search}
										withNotes
										withBars
									/>
								</InsightSection>
								<MoreLine
									label="Did you follow the plan, spread and symbols"
									isOpen={isOpen}
									onOpenChange={setIsOpen}
								>
									<MorePerformance strategyId={strategyId} data={data} />
								</MoreLine>
							</>
						)}
					</div>
				);
			}}
		</InsightQuery>
	);
}

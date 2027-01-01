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
import {
	averageRText,
	FEW_TRADES,
	isFew,
	recordText,
} from "@/lib/insight-text";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
import { plural } from "@/lib/risk-rule-format";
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
	const record = recordText(all.wins, all.losses, all.breakeven);
	return (
		<div className="metric-row grid-cols-2 md:grid-cols-4">
			<MetricCard
				label="Closed trades"
				value={all.count}
				sub={isFew(all.count) ? `${record}. ${FEW_TRADES}` : record}
			/>
			<WinRateCard
				winRate={all.winRate}
				neededWinRate={all.neededWinRate}
				decidedTrades={all.wins + all.losses}
				sub={all.winRate === null ? "No win or loss yet" : undefined}
				definition="Wins over wins plus losses. Breakeven trades are left out of both."
			/>
			<MetricCard
				label="Average trade"
				value={money(all.avgPnl)}
				sub={
					avgR === null ? "No trade has an R" : `Average ${averageRText(avgR)}`
				}
			/>
			<MetricCard label="Result" value={money(all.totalPnl)} />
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
					<div className="space-y-8">
						{all.count > 0 ? (
							<div className="space-y-3">
								<Figures all={all} avgR={data.avgR} />
								<BreakevenNote />
							</div>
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
									/>
								</InsightSection>
								<MoreLine
									label="Plan adherence, spread and symbols"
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

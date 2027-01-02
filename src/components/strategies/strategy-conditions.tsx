import { ResultBar } from "@/components/insights/result-bar";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { type BarScale, scaleOf } from "@/lib/bar-scale";
import type { GroupSummary } from "@/lib/group-summary";
import { FEW_TRADES, fewNote, isFew, isMarkedFew } from "@/lib/insight-text";
import { UNAVAILABLE } from "@/lib/metric";
import { PlaybookCriterionKind } from "@/lib/playbook";
import { plural } from "@/lib/risk-rule-format";
import type { ConditionResult } from "@/lib/strategy-conditions";
import { cn } from "@/lib/utils";

const HEAD =
	"h-[30px] px-2 text-right text-xs font-normal whitespace-nowrap text-faint last:pr-0";
const CELL = "px-2 text-right whitespace-nowrap last:pr-0";
const WIDE_ONLY = "max-md:hidden";

const KIND_HEAD: Record<PlaybookCriterionKind, string> = {
	[PlaybookCriterionKind.Entry]: "Before you enter",
	[PlaybookCriterionKind.Invalidation]: "The idea is wrong when",
};

/** The average result of the trades on one side of a condition, as a bar and a number. */
function AverageCell({
	summary,
	scale,
	isHollow,
}: {
	summary: GroupSummary;
	scale: BarScale;
	isHollow: boolean;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	return (
		<td className={cn(CELL, WIDE_ONLY, "py-1.5")}>
			<span className="flex items-center justify-end gap-3">
				{summary.count > 0 && (
					<span className="w-24">
						<ResultBar
							value={summary.avgPnl}
							scale={scale}
							isThick
							isHollow={isHollow}
						/>
					</span>
				)}
				<span className="min-w-16">
					{summary.count
						? formatMoney(summary.avgPnl, currency, { signed: true })
						: UNAVAILABLE}
				</span>
			</span>
		</td>
	);
}

function ConditionRow({
	condition: { criterion, met, missed },
	scale,
	counts,
}: {
	condition: ConditionResult;
	scale: BarScale;
	counts: number[];
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const answered = met.count + missed.count;
	const share = answered
		? `${Math.round((met.count / answered) * 100)}%`
		: UNAVAILABLE;
	const average = ({ count, avgPnl }: GroupSummary) =>
		count ? formatMoney(avgPnl, currency, { signed: true }) : UNAVAILABLE;
	return (
		<tr className="h-[35px] align-top">
			<th scope="row" className="py-1.5 pr-2 text-left font-normal">
				{criterion.text}
				{!criterion.required && (
					<span className="text-muted-foreground"> (optional)</span>
				)}
				{answered > 0 && (isFew(met.count) || isFew(missed.count)) && (
					<span className="sr-only">{FEW_TRADES}</span>
				)}
				<span className="block text-xs text-muted-foreground md:hidden">
					{answered
						? `Average ${average(met)} with it, ${average(missed)} without it`
						: "Not checked yet"}
				</span>
			</th>
			<td className={cn(CELL, "py-1.5")}>{share}</td>
			<td className={cn(CELL, "py-1.5")}>
				{answered ? missed.count : UNAVAILABLE}
			</td>
			{[met, missed].map((summary, side) => (
				<AverageCell
					key={side === 0 ? "met" : "missed"}
					summary={summary}
					scale={scale}
					isHollow={isMarkedFew(summary.count, counts)}
				/>
			))}
		</tr>
	);
}

/** Each condition of the playbook, with the trades that met it and the ones that did not. */
export function StrategyConditions({
	conditions,
	closedTrades,
}: {
	conditions: ConditionResult[];
	closedTrades: number;
}) {
	if (conditions.length === 0)
		return (
			<p className="text-sm text-muted-foreground">
				No conditions yet. Edit the strategy to add what you check before you
				enter.
			</p>
		);
	const kinds = Object.values(PlaybookCriterionKind).filter((kind) =>
		conditions.some(({ criterion }) => criterion.kind === kind),
	);
	const isChecked = conditions.some(
		({ met, missed }) => met.count + missed.count > 0,
	);
	const sides = conditions
		.flatMap(({ met, missed }) => [met, missed])
		.filter(({ count }) => count > 0);
	const scale = scaleOf(sides.map(({ avgPnl }) => avgPnl));
	const counts = sides.map(({ count }) => count);
	const note = fewNote(counts, "average", "a hollow bar");
	return (
		<>
			<table className="w-full text-sm">
				<caption className="sr-only">
					{`Conditions, over ${plural(closedTrades, "closed trade")}. With it and without it are average results.`}
				</caption>
				{kinds.map((kind, index) => (
					<tbody key={kind}>
						<tr>
							<th
								scope="rowgroup"
								className={cn(HEAD, "w-full pl-0 text-left whitespace-nowrap")}
							>
								{KIND_HEAD[kind]}
							</th>
							{index === 0 && (
								<>
									<th scope="col" className={HEAD}>
										Met
									</th>
									<th scope="col" className={HEAD}>
										Missed
									</th>
									<th scope="col" className={cn(HEAD, WIDE_ONLY)}>
										Average with it
									</th>
									<th scope="col" className={cn(HEAD, WIDE_ONLY)}>
										Without it
									</th>
								</>
							)}
						</tr>
						{conditions
							.filter(({ criterion }) => criterion.kind === kind)
							.map((condition) => (
								<ConditionRow
									key={condition.criterion.id}
									condition={condition}
									scale={scale}
									counts={counts}
								/>
							))}
					</tbody>
				))}
			</table>
			{note && <p className="text-xs text-muted-foreground">{note}</p>}
			{!isChecked && closedTrades > 0 && (
				<p className="text-xs text-muted-foreground">
					Check the conditions when you review a trade to see what each one is
					worth.
				</p>
			)}
		</>
	);
}

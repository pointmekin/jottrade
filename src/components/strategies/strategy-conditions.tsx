import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import type { GroupSummary } from "@/lib/group-summary";
import { FEW_TRADES, isFew } from "@/lib/insight-text";
import { UNAVAILABLE } from "@/lib/metric";
import { PlaybookCriterionKind } from "@/lib/playbook";
import { plural } from "@/lib/risk-rule-format";
import type { ConditionResult } from "@/lib/strategy-conditions";
import { cn } from "@/lib/utils";

const HEAD =
	"h-[30px] px-2 text-right text-xs font-normal text-faint last:pr-0";
const CELL = "px-2 text-right whitespace-nowrap last:pr-0";
const WIDE_ONLY = "max-md:hidden";

const KIND_HEAD: Record<PlaybookCriterionKind, string> = {
	[PlaybookCriterionKind.Entry]: "Before you enter",
	[PlaybookCriterionKind.Invalidation]: "The idea is wrong when",
};

function ConditionRow({ criterion, met, missed }: ConditionResult) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const answered = met.count + missed.count;
	const share = answered
		? `${Math.round((met.count / answered) * 100)}%`
		: UNAVAILABLE;
	const average = ({ count, avgPnl }: GroupSummary) =>
		count ? formatMoney(avgPnl, currency, { signed: true }) : UNAVAILABLE;
	const few = isFew(met.count) || isFew(missed.count);
	return (
		<tr className="h-[35px] align-top">
			<th scope="row" className="py-1.5 pr-2 text-left font-normal">
				{criterion.text}
				{!criterion.required && (
					<span className="text-muted-foreground"> (optional)</span>
				)}
				{answered > 0 && few && (
					<span className="ml-1.5 whitespace-nowrap text-xs text-faint">
						{FEW_TRADES}
					</span>
				)}
				<span className="block text-xs text-muted-foreground md:hidden">
					{answered
						? `Average ${average(met)} when met, ${average(missed)} when missed`
						: "Not checked yet"}
				</span>
			</th>
			<td className={cn(CELL, "py-1.5")}>{share}</td>
			<td className={cn(CELL, WIDE_ONLY, "py-1.5")}>{average(met)}</td>
			<td className={cn(CELL, WIDE_ONLY, "py-1.5")}>{average(missed)}</td>
			<td className={cn(CELL, "py-1.5")}>
				{answered ? missed.count : UNAVAILABLE}
			</td>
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
	return (
		<>
			<table className="w-full text-sm">
				<caption className="sr-only">
					{`Conditions, over ${plural(closedTrades, "closed trade")}`}
				</caption>
				{kinds.map((kind) => (
					<tbody key={kind}>
						<tr>
							<th
								scope="col"
								className={cn(HEAD, "w-full pl-0 text-left whitespace-nowrap")}
							>
								{KIND_HEAD[kind]}
							</th>
							<th scope="col" className={HEAD}>
								Met
							</th>
							<th
								scope="col"
								className={cn(HEAD, WIDE_ONLY, "whitespace-nowrap")}
							>
								Average when met
							</th>
							<th
								scope="col"
								className={cn(HEAD, WIDE_ONLY, "whitespace-nowrap")}
							>
								When missed
							</th>
							<th scope="col" className={cn(HEAD, "md:whitespace-nowrap")}>
								Times missed
							</th>
						</tr>
						{conditions
							.filter(({ criterion }) => criterion.kind === kind)
							.map((condition) => (
								<ConditionRow key={condition.criterion.id} {...condition} />
							))}
					</tbody>
				))}
			</table>
			{!isChecked && closedTrades > 0 && (
				<p className="text-xs text-muted-foreground">
					Check the conditions when you review a trade to see what each one is
					worth.
				</p>
			)}
		</>
	);
}

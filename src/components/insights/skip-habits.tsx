import { useState } from "react";
import { ResultChart } from "@/components/home/result-chart";
import { InsightSection } from "@/components/insights/insight-section";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import type { FormatMoney } from "@/lib/currency";
import { isFinding } from "@/lib/habit-finding";
import { resultWithout, type SkipPoint } from "@/lib/insights";
import { LEAD_FIGURE, METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { LineUnit, linePoints } from "@/lib/result-line";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";
import type { HabitInsights } from "@/server/getInsights";

/** The running result as the points of a result line. */
const lineOf = (points: SkipPoint[], line: "actual" | "without") =>
	linePoints(
		points.map((point) => ({
			date: point.day,
			balance: point[line],
			performance: point[line],
		})),
		[],
		LineUnit.Money,
	);

function differenceText(
	difference: number,
	currency: string,
	formatMoney: FormatMoney,
) {
	if (difference === 0) return "The same as your result.";
	const amount = formatMoney(Math.abs(difference), currency);
	return `${amount} ${difference > 0 ? "better" : "worse"} than your result.`;
}

function LineKey({
	isDashed,
	children,
}: {
	isDashed?: boolean;
	children: string;
}) {
	return (
		<span className="flex items-center gap-1.5">
			<span
				aria-hidden
				className={cn(
					"w-4 border-t-[1.5px]",
					isDashed ? "border-dashed border-foreground" : "border-foreground",
				)}
			/>
			{children}
		</span>
	);
}

/** The result with and without the trades of one or more habits that stand out. */
export function SkipHabits({ data }: { data: HabitInsights }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const costly = data.habits.filter(isFinding);
	const [picked, setPicked] = useState<string[]>();
	if (costly.length === 0) return null;

	const chosen = picked ?? [costly[0].key];
	const isChosen = (key: string) => chosen.includes(key);
	const toggle = (key: string) =>
		setPicked(
			isChosen(key) ? chosen.filter((each) => each !== key) : [...chosen, key],
		);
	const shown = costly.map(({ key }) => key).filter(isChosen);
	const { points, skipped, actual, without } = resultWithout(
		data.trades,
		shown,
	);
	const money = (value: number) =>
		formatMoney(value, currency, { signed: true });

	const axisFormat = (value: number, signed: boolean) =>
		formatMoney(value, currency, { signed, maximumFractionDigits: 0 });

	return (
		<InsightSection
			title="What if you had skipped"
			actions={
				<fieldset className="flex flex-wrap gap-1">
					<legend className="sr-only">Habits to skip</legend>
					{costly.map(({ key, name }) => (
						<button
							key={key}
							type="button"
							aria-pressed={isChosen(key)}
							onClick={() => toggle(key)}
							className={cn(
								"h-[30px] rounded-md px-2.5 text-xs transition-colors pointer-coarse:h-10 pointer-coarse:px-3",
								isChosen(key)
									? "bg-pressed text-foreground"
									: "bg-field text-muted-foreground hover:text-foreground",
							)}
						>
							{name}
						</button>
					))}
				</fieldset>
			}
		>
			<div aria-live="polite">
				{shown.length === 0 ? (
					<p className="text-sm text-muted-foreground">
						Choose a habit to see your result without its trades.
					</p>
				) : (
					<>
						<p className="text-sm text-muted-foreground">
							{`Without ${skipped === 1 ? "this" : "these"} ${plural(skipped, "trade")}:`}{" "}
							<span
								className={cn(
									"block font-medium",
									LEAD_FIGURE,
									METRIC_TONE_CLASS[toneOf(without)],
								)}
							>
								{money(without)}
							</span>
						</p>
						<p className="text-sm text-muted-foreground">
							{`${differenceText(without - actual, currency, formatMoney)} A best case, chosen after the fact.`}
						</p>
					</>
				)}
			</div>
			<div className="pt-3">
				<ResultChart
					label="Your result, and without those trades,"
					points={lineOf(points, "actual")}
					other={{ name: "Without them", points: lineOf(points, "without") }}
					format={(value, signed) => formatMoney(value, currency, { signed })}
					axisFormat={axisFormat}
					hasZero
				/>
			</div>
			<p className="flex gap-4 text-xs text-muted-foreground">
				<LineKey>Your result</LineKey>
				<LineKey isDashed>Without them</LineKey>
			</p>
		</InsightSection>
	);
}

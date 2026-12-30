import { lazy, Suspense, useState } from "react";
import { InsightSection } from "@/components/insights/insight-section";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import type { FormatMoney } from "@/lib/currency";
import { isFinding } from "@/lib/habit-finding";
import { resultWithout } from "@/lib/insights";
import { plural } from "@/lib/risk-rule-format";
import { cn } from "@/lib/utils";
import type { HabitInsights } from "@/server/getInsights";

const SkipChart = lazy(() =>
	import("@/components/insights/skip-chart").then((module) => ({
		default: module.SkipChart,
	})),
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
					isDashed
						? "border-dashed border-muted-foreground"
						: "border-foreground",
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
	if (costly.length === 0)
		return (
			<InsightSection title="What if you had skipped">
				<p className="text-sm text-muted-foreground">
					No habit here lost clearly more than your other trades.
				</p>
			</InsightSection>
		);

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

	return (
		<div className="grid gap-x-14 gap-y-6 lg:grid-cols-[18rem_1fr]">
			<InsightSection title="What if you had skipped">
				<fieldset className="flex flex-wrap gap-1">
					<legend className="sr-only">Habits to skip</legend>
					{costly.map(({ key, name }) => (
						<button
							key={key}
							type="button"
							aria-pressed={isChosen(key)}
							onClick={() => toggle(key)}
							className={cn(
								"h-6 rounded-sm px-2 text-xs transition-colors pointer-coarse:h-10 pointer-coarse:px-3",
								isChosen(key)
									? "bg-pressed text-foreground"
									: "bg-secondary text-muted-foreground hover:text-foreground",
							)}
						>
							{name}
						</button>
					))}
				</fieldset>
				<div aria-live="polite" className="pt-3">
					{shown.length === 0 ? (
						<p className="text-sm text-muted-foreground">
							Choose a habit to see your result without its trades.
						</p>
					) : (
						<>
							<p className="text-base font-medium">
								{`Without ${skipped === 1 ? "this" : "these"} ${plural(skipped, "trade")}: ${money(without)}`}
							</p>
							<p className="mt-1 text-sm text-muted-foreground">
								{`${differenceText(without - actual, currency, formatMoney)} A best case, chosen after the fact.`}
							</p>
						</>
					)}
				</div>
			</InsightSection>
			<InsightSection
				title="Your result, and without those trades"
				actions={
					<p className="flex gap-4 text-xs text-muted-foreground">
						<LineKey>Actual</LineKey>
						<LineKey isDashed>Without them</LineKey>
					</p>
				}
			>
				<div
					role="img"
					aria-label={`Your result ends at ${money(actual)}. Without these trades it ends at ${money(without)}.`}
					className="h-52"
				>
					<Suspense fallback={<Skeleton className="h-full w-full" />}>
						<SkipChart points={points} />
					</Suspense>
				</div>
			</InsightSection>
		</div>
	);
}

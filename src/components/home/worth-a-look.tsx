import { Link, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { HabitAction } from "@/components/insights/habit-action";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrency } from "@/hooks/use-currency";
import type { useHomeScope } from "@/hooks/use-home";
import { useMoney } from "@/hooks/use-money";
import { useScopeSearch } from "@/hooks/use-scope-search";
import { useHomeToday } from "@/hooks/use-today";
import { type HomeFinding, homeFindings } from "@/lib/home-findings";
import { plural } from "@/lib/risk-rule-format";
import type { RiskRules } from "@/lib/risk-rules";
import { savedRuleText } from "@/lib/rule-suggestion";
import { HomeQuery } from "./home-query";

function WorkItem({
	finding,
	savedRules,
}: {
	finding: HomeFinding;
	savedRules: RiskRules | null | undefined;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const scope = useScopeSearch();
	const { row, rule, search } = finding;
	const saved =
		rule &&
		savedRules &&
		savedRuleText(rule, savedRules, currency, formatMoney);
	const money = (value: number) =>
		formatMoney(value, currency, { signed: true });
	return (
		<li className="py-1">
			<Link
				to="/trades"
				search={{ ...scope, ...search }}
				className="inline-flex min-h-6 items-center text-sm underline-offset-4 hover:underline"
			>
				{`${row.name}: ${money(row.avgPnl)} a trade, the others ${money(row.othersAvg)}. ${plural(row.count, "trade")}.`}
			</Link>
			{saved ? (
				<p className="text-sm text-muted-foreground">
					{saved}{" "}
					<Link
						to="/settings/rules"
						className="text-foreground underline-offset-4 hover:underline"
					>
						Change
					</Link>
				</p>
			) : (
				<div>
					<HabitAction row={row} rule={rule} search={search} isPlain />
				</div>
			)}
		</li>
	);
}

/** The habit that lost the most, with something to do about it. */
export function WorthALook({
	habits,
}: Pick<ReturnType<typeof useHomeScope>, "habits">) {
	const search = useSearch({ from: "/_authenticated/home" });
	const { data: today } = useHomeToday();
	const [isAll, setIsAll] = useState(false);
	if (habits.data && homeFindings(habits.data, search).length === 0)
		return null;
	return (
		<section
			aria-label="Worth a look"
			className="min-w-0 rounded-lg bg-card p-4"
		>
			<h2 className="mb-1 text-lg font-medium">Worth a look</h2>
			<HomeQuery
				query={habits}
				name="habits"
				loading={<Skeleton className="h-10 w-full" />}
			>
				{(data) => {
					const findings = homeFindings(data, search);
					const shown = isAll ? findings : findings.slice(0, 1);
					const more = findings.length - shown.length;
					return (
						<>
							<ul>
								{shown.map((finding) => (
									<WorkItem
										key={finding.row.key}
										finding={finding}
										savedRules={today?.savedRules}
									/>
								))}
							</ul>
							{more > 0 && (
								<Button
									variant="link"
									className="px-0 text-muted-foreground pointer-coarse:px-0"
									onClick={() => setIsAll(true)}
								>
									{`${more} more`}
								</Button>
							)}
						</>
					);
				}}
			</HomeQuery>
		</section>
	);
}

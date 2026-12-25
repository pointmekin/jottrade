import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/use-accounts";
import { useCurrency } from "@/hooks/use-currency";
import type { HomeSummary, useHomeScope } from "@/hooks/use-home";
import { AccountEntriesView } from "@/lib/account-entry";
import { formatMoney } from "@/lib/currency";
import { averageRText } from "@/lib/insight-text";
import { deepestDrop, LineUnit, linePoints } from "@/lib/result-line";
import type { HomeTrades } from "@/server/homeActions";
import { HomeQuery } from "./home-query";
import { ResultChart } from "./result-chart";
import { ResultFigures } from "./result-figures";

function Switch({
	label,
	isOn,
	onChange,
}: {
	label: string;
	isOn: boolean;
	onChange: (isOn: boolean) => void;
}) {
	return (
		<Button
			variant="ghost"
			aria-pressed={isOn}
			className="px-2 aria-pressed:bg-secondary aria-pressed:text-foreground pointer-coarse:px-2.5"
			onClick={() => onChange(!isOn)}
		>
			{label}
		</Button>
	);
}

function BalanceNote({ summary }: { summary: HomeSummary }) {
	const { group } = useAccounts();
	const { stats, scope } = summary;
	const isFunded = stats.openingBalance !== 0 || stats.netDeposits !== 0;
	return (
		<p className="text-sm text-muted-foreground">
			Trades plus deposits and withdrawals
			{scope.isFiltered &&
				(group ? ", for all counted accounts" : ", for the whole account")}
			.
			{!isFunded && (
				<>
					{" No deposits recorded, so it starts at zero. "}
					<Link
						to="/settings/accounts"
						search={{ entries: AccountEntriesView.Funding }}
						className="text-foreground underline underline-offset-4"
					>
						Add deposits
					</Link>
				</>
			)}
		</p>
	);
}

function RNote({ trades }: { trades: HomeTrades }) {
	const { withR, count } = trades;
	if (withR === count) return null;
	return (
		<p className="text-sm text-muted-foreground">
			{`${withR} of ${count} closed trades have an original stop. The others are not in R.`}
		</p>
	);
}

const HEADING = {
	[LineUnit.Money]: "Result",
	[LineUnit.R]: "Result",
	[LineUnit.Balance]: "Balance",
};

function Result({
	summary,
	trades,
}: {
	summary: HomeSummary;
	/** Without it, the line has no notes and no R. */
	trades: HomeTrades | undefined;
}) {
	const currency = useCurrency();
	const [isNotesOn, setIsNotesOn] = useState(false);
	const [isDropOn, setIsDropOn] = useState(false);
	const [chosen, setUnit] = useState<LineUnit>(LineUnit.Money);
	const unit = chosen === LineUnit.R && !trades ? LineUnit.Money : chosen;
	const isInR = unit === LineUnit.R;
	const isBalance = unit === LineUnit.Balance;
	const points = linePoints(
		isBalance ? summary.equityCurve : summary.resultCurve,
		trades?.days ?? [],
		unit,
	);
	const format = (value: number, signed: boolean) =>
		isInR ? averageRText(value) : formatMoney(value, currency, { signed });
	const axisFormat = (value: number, signed: boolean) =>
		isInR
			? averageRText(value, 1)
			: formatMoney(value, currency, { signed, maximumFractionDigits: 0 });
	const { stats } = summary;
	const figure = {
		[LineUnit.Money]: format(stats.totalPnL, true),
		[LineUnit.R]: trades?.withR ? format(points.at(-1)?.value ?? 0, true) : "—",
		[LineUnit.Balance]: format(stats.totalBalance, false),
	}[unit];
	const toggle = (next: LineUnit) => (isOn: boolean) =>
		setUnit(isOn ? next : LineUnit.Money);
	return (
		<>
			<div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
				<div>
					<h2 className="text-sm text-muted-foreground">{HEADING[unit]}</h2>
					<p className="text-2xl font-medium tracking-[-0.01em]">{figure}</p>
				</div>
				<div className="-mr-2 flex">
					{trades && (
						<Switch label="Notes" isOn={isNotesOn} onChange={setIsNotesOn} />
					)}
					<Switch label="Drop" isOn={isDropOn} onChange={setIsDropOn} />
					{trades && (
						<Switch label="In R" isOn={isInR} onChange={toggle(LineUnit.R)} />
					)}
					<Switch
						label="Balance"
						isOn={isBalance}
						onChange={toggle(LineUnit.Balance)}
					/>
				</div>
			</div>
			{unit === LineUnit.Money && (
				<p className="text-sm text-muted-foreground">
					Trades only, without deposits and withdrawals.
				</p>
			)}
			{isBalance && <BalanceNote summary={summary} />}
			{isInR && trades && <RNote trades={trades} />}
			<div className="mt-3">
				<ResultChart
					label={HEADING[unit]}
					points={points}
					format={format}
					axisFormat={axisFormat}
					hasZero={!isBalance}
					isNotesOn={isNotesOn}
					isDropOn={isDropOn}
				/>
			</div>
			<ResultFigures
				summary={summary}
				trades={trades}
				drop={deepestDrop(points)}
				isInR={isInR}
				isWholeAccount={isBalance}
			/>
		</>
	);
}

/** "How is it going?" One line for the chosen days. */
export function ResultSection({
	summary,
	trades,
}: Pick<ReturnType<typeof useHomeScope>, "summary" | "trades">) {
	return (
		<section aria-label="Result" className="min-w-0">
			<HomeQuery
				query={summary}
				name="result"
				loading={
					<>
						<Skeleton className="h-10 w-32" />
						<Skeleton className="h-58 w-full" />
						<Skeleton className="h-9 w-80 max-w-full" />
					</>
				}
			>
				{(data) =>
					data.resultCurve.length > 0 && (
						<Result summary={data} trades={trades.data} />
					)
				}
			</HomeQuery>
		</section>
	);
}

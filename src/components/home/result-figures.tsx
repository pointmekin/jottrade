import type { ReactNode } from "react";
import { HoverDetail } from "@/components/hover-detail";
import { useAccounts } from "@/hooks/use-accounts";
import { useBreakevenNote } from "@/hooks/use-breakeven-note";
import { useCurrency } from "@/hooks/use-currency";
import { useDayClock } from "@/hooks/use-day-clock";
import type { HomeSummary } from "@/hooks/use-home";
import { useMoney } from "@/hooks/use-money";
import {
	averageRText,
	neededWinRateText,
	winRateText,
} from "@/lib/insight-text";
import { UNAVAILABLE } from "@/lib/metric";
import { computeMaxDrawdown } from "@/lib/risk-metrics";
import { plural } from "@/lib/risk-rule-format";
import { twoFallsText } from "@/lib/risk-text";
import { tradingDay } from "@/lib/trading-day";
import { cn } from "@/lib/utils";
import type { HomeTrades } from "@/server/homeActions";
import { SplitBar } from "./split-bar";
import { WinLossBars } from "./win-loss-bars";

type FigureProps = {
	label: string;
	value: ReactNode;
	/** The same figure as a picture. */
	bar?: ReactNode;
	/** The value itself has a picture. */
	isWide?: boolean;
	detail: string[];
};

function Figure({ label, value, bar, isWide, detail }: FigureProps) {
	return (
		<HoverDetail
			detail={detail.map((line) => <p key={line}>{line}</p>)}
			className={cn(
				"min-w-0",
				(bar || isWide) && "max-sm:col-span-2 sm:min-w-44 sm:flex-1",
			)}
		>
			<span className="block text-xs text-muted-foreground">{label}</span>
			{bar}
			<span className="block text-base">{value}</span>
		</HoverDetail>
	);
}

function averageDetail(
	trades: HomeTrades | undefined,
	money: string,
	r: string,
) {
	if (!trades) return ["The average did not load yet."];
	return [
		`${money} over ${plural(trades.count, "closed trade")}.`,
		trades.withR
			? `${r} over the ${trades.withR} with an original stop.`
			: "No trade here has an original stop, so there is no R.",
	];
}

/** The drawdown of the balance as a percent, for a drop in view that is that of the account. */
function dropPercent(summary: HomeSummary, today: string): string[] {
	const drawdown = computeMaxDrawdown(
		summary.equityCurve,
		summary.firstDepositDay,
	);
	const { percent } = drawdown;
	if (percent === null) return [];
	const days = twoFallsText(drawdown, today);
	if (!days) return [`${percent}% of the balance at the peak.`];
	return [
		`This drop: ${days.dollars}.`,
		`Another drop is the largest in percent: ${percent}% of the balance at its peak, ${days.percent}.`,
	];
}

function dropFigure(
	{
		summary,
		drop,
		isInR,
		isWholeAccount,
		isGroup,
	}: ResultFiguresProps & { isGroup: boolean },
	money: (value: number) => string,
	today: string,
): FigureProps {
	const isFiltered = summary.scope.isFiltered && !isWholeAccount;
	const isAccountDrop = drop > 0 && !isInR && !isFiltered && !isGroup;
	const detail = [
		"The largest fall of the running result from a peak, at the end of each day. Deposits and withdrawals do not count.",
	];
	if (isAccountDrop) detail.push(...dropPercent(summary, today));
	if (isGroup)
		detail.push(
			"It is the drop of all counted accounts together, not the sum of their own drops.",
		);
	if (isFiltered)
		detail.push(
			`It is the drop of the filtered trades. Insights has the one of ${isGroup ? "all counted accounts" : "the account"}.`,
		);
	const amount = isInR ? averageRText(-drop) : money(-drop);
	return { label: "Deepest drop", value: drop === 0 ? "None" : amount, detail };
}

function profitFactorText(profitFactor: number | null) {
	if (profitFactor === null)
		return "There is no losing trade to compare with, so there is no profit factor.";
	const value = profitFactor.toFixed(2);
	return `Profit factor ${value}: the money won is ${value} times the money lost.`;
}

function winRateFigure(
	{ stats }: HomeSummary,
	breakevenRule: string | null,
): FigureProps {
	const { winningTrades, losingTrades, breakevenTrades } = stats;
	const decided = winningTrades + losingTrades;
	return {
		label: "Win rate",
		bar: (
			<SplitBar
				won={winningTrades}
				even={breakevenTrades}
				lost={losingTrades}
			/>
		),
		value: (
			<>
				{winRateText(stats.winRate)}{" "}
				<span className="text-sm text-muted-foreground">
					{`${winningTrades} of ${decided}`}
				</span>
			</>
		),
		detail: [
			`${plural(winningTrades, "win")}, ${plural(losingTrades, "loss", "losses")} and ${breakevenTrades} at breakeven.`,
			"A breakeven trade is not in the rate.",
			neededWinRateText(stats.neededWinRate, decided),
			breakevenRule,
		].filter((line) => line !== null),
	};
}

function sidesFigure(
	trades: HomeTrades | undefined,
	profitFactor: number | null,
	money: (value: number) => string,
): FigureProps {
	const won = trades?.avgWin ?? null;
	const lost = trades?.avgLoss ?? null;
	return {
		label: "Average win and loss",
		isWide: true,
		value:
			won === null && lost === null ? (
				UNAVAILABLE
			) : (
				<WinLossBars won={won} lost={lost} format={money} />
			),
		detail: [profitFactorText(profitFactor)],
	};
}

type ResultFiguresProps = {
	summary: HomeSummary;
	trades: HomeTrades | undefined;
	/** The deepest drop of the line in view. */
	drop: number;
	isInR: boolean;
	/** The line in view is the balance of the account. */
	isWholeAccount: boolean;
};

/** Four numbers. The two about winning and losing have a bar. Each one explains itself on hover and on focus. */
export function ResultFigures(props: ResultFiguresProps) {
	const { summary, trades, isInR } = props;
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const { group } = useAccounts();
	const breakevenRule = useBreakevenNote();
	const today = tradingDay(new Date(), useDayClock());
	const { stats } = summary;
	const money = (value: number) =>
		formatMoney(value, currency, { signed: true });
	const averageMoney = trades?.count ? money(trades.avgPnl) : UNAVAILABLE;
	const averageR = averageRText(trades?.avgR ?? null);
	const figures: FigureProps[] = [
		winRateFigure(summary, breakevenRule),
		sidesFigure(trades, stats.profitFactor, money),
		{
			label: "Average trade",
			value: isInR ? averageR : averageMoney,
			detail: averageDetail(trades, averageMoney, averageR),
		},
		dropFigure({ ...props, isGroup: group !== undefined }, money, today),
	];
	return (
		<section
			aria-label="Key numbers"
			className="mt-5 grid grid-cols-2 items-start gap-x-8 gap-y-3.5 sm:flex sm:flex-wrap"
		>
			{figures.map((figure) => (
				<Figure key={figure.label} {...figure} />
			))}
		</section>
	);
}

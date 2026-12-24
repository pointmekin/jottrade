import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useOpenRisk } from "@/hooks/use-open-risk";
import { useRuleCheck } from "@/hooks/use-rule-check";
import { formatMoney, roundCents } from "@/lib/currency";
import { stopSideError, unitOf } from "@/lib/log-trade";
import {
	type OpenRisk,
	openTradesOf,
	sumRisk,
	togetherText,
} from "@/lib/open-risk";
import type { RiskRules } from "@/lib/risk-rules";
import { missingForRisk, suggestSize } from "@/lib/suggested-size";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import {
	calculateInitialRisk,
	calculatePlannedRewardRisk,
} from "@/lib/trade-risk";

const EMPTY = "–";
const TIME = new Intl.DateTimeFormat("en-GB", {
	hour: "2-digit",
	minute: "2-digit",
});
const DAY = new Intl.DateTimeFormat("en-US", {
	month: "short",
	day: "numeric",
});

function openedAt(iso: string) {
	const date = new Date(iso);
	const time = TIME.format(date);
	const isToday = date.toDateString() === new Date().toDateString();
	return isToday ? time : `${DAY.format(date)}, ${time}`;
}

function planOf(values: TradeCaptureValues, accountCurrency: string) {
	try {
		return calculateInitialRisk({ ...values, accountCurrency });
	} catch {
		return null;
	}
}

/** The risk, its share of the balance and the reward, updated while the trader types. */
export function RiskFigures({
	values,
	currency,
	errorId,
	children,
}: {
	values: TradeCaptureValues;
	currency: string;
	errorId?: string;
	children?: ReactNode;
}) {
	const stopError = stopSideError(values);
	const plan = planOf(values, currency);
	const amount = plan?.initialRiskAmount;
	const percent = plan?.initialRiskPercent;
	const reward = calculatePlannedRewardRisk(plan?.initialRiskSnapshot);
	const missing = missingForRisk(values, currency);
	const figures = [
		["You risk", amount ? formatMoney(Number(amount), currency) : EMPTY],
		["Of balance", percent ? `${Number(percent).toFixed(2)}%` : EMPTY],
		["Could make", reward === null ? EMPTY : `${reward.toFixed(1)}R`],
	];
	return (
		<div className="space-y-2 text-sm text-muted-foreground">
			<output aria-live="polite" className="flex justify-between gap-3">
				{figures.map(([label, value]) => (
					<span key={label} className="flex flex-col">
						<span className="text-xs">{label}</span>{" "}
						<span className="font-medium text-foreground text-lg tabular-nums">
							{value}
						</span>
					</span>
				))}
			</output>
			{stopError && (
				<p id={errorId} role="alert" className="text-warning">
					{stopError}
				</p>
			)}
			{missing && !stopError && <p>{`Add ${missing} to see your risk.`}</p>}
			{children}
		</div>
	);
}

/** What the open trades and the loss limits of the account mean for this trade. */
export function RiskAgainstAccount({
	values,
	currency,
	portfolioId,
	onSizeChange,
}: {
	values: TradeCaptureValues;
	currency: string;
	portfolioId: number;
	onSizeChange: (quantity: string) => void;
}) {
	const openRisk = useOpenRisk(portfolioId);
	const { query } = useRuleCheck(values, portfolioId);
	if (values.exitPrice || !values.symbol.trim()) return null;
	if (openRisk.isError)
		return <p>Could not read your open trades, so there is no size here.</p>;
	if (!openRisk.data) return null;
	const unit = unitOf(values.symbol);
	const inSymbol = openTradesOf(openRisk.data, values.symbol);
	const amount = planOf(values, currency)?.initialRiskAmount;
	const risk = amount ? Number(amount) : null;
	const together = togetherText(
		inSymbol,
		{ side: values.side, quantity: values.quantity, risk, unit },
		currency,
		openedAt,
	);
	const isOver =
		risk !== null &&
		isOverTradeLimit(query.data?.version?.rules, inSymbol, risk, values);
	const suggestion =
		query.data && !missingForRisk(values, currency)
			? suggestSize(values, query.data, openRisk.data)
			: null;
	return (
		<>
			{suggestion && "size" in suggestion && (
				<Button
					type="button"
					variant="link"
					className="h-auto whitespace-normal px-0 text-left text-muted-foreground hover:text-foreground pointer-coarse:min-h-9 pointer-coarse:px-0"
					onClick={() => onSizeChange(suggestion.size)}
				>
					{`Up to ${suggestion.size} ${unit} keeps you inside your loss limits`}
				</Button>
			)}
			{together && (
				<p>
					{together}
					{isOver && " That is over your limit for one trade."}
				</p>
			)}
			{suggestion && "reason" in suggestion && <p>{suggestion.reason}</p>}
		</>
	);
}

// The stored rule check reads one trade alone, so this stays a sentence and not a broken rule.
function isOverTradeLimit(
	rules: RiskRules | undefined,
	inSymbol: OpenRisk[],
	risk: number,
	values: TradeCaptureValues,
) {
	const held = sumRisk(inSymbol);
	if (!rules || !inSymbol.length || held === null) return false;
	const total = held + risk;
	const balance = Number(values.balanceAccount);
	return (
		roundCents(total) > Number(rules.maxTradeRiskAmount ?? Infinity) ||
		(balance > 0 &&
			roundCents((total / balance) * 100) >
				Number(rules.maxTradeRiskPercent ?? Infinity))
	);
}

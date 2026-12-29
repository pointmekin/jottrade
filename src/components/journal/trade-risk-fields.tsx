import type { ReactNode } from "react";
import { FoldedFields } from "@/components/folded-fields";
import { isEntryRateShown } from "@/lib/log-trade";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import type { RiskInputs } from "@/lib/trade-risk-schema";
import { ContractFields } from "./contract-fields";
import { OverallAfterTrade } from "./overall-after-trade";
import { RiskAgainstAccount, RiskFigures } from "./risk-figures";
import { RiskInput } from "./risk-input";
import { RuleCheckPreview } from "./rule-check-preview";

const FIELDS = [
	["initialStopPrice", "Initial stop price"],
	["entryQuoteToAccountRate", "Entry FX rate (account money per quote unit)"],
	["balanceAccount", "Balance used for risk %"],
] as const;
type RiskPatch = Partial<RiskInputs & { ruleNote: string; quantity: string }>;

interface RiskFieldsProps {
	values: TradeCaptureValues;
	currency: string;
	portfolioId?: number;
	onChange: (patch: RiskPatch) => void;
	/** Shows the stop next to `leading` and folds the rare inputs away. */
	isCompact?: boolean;
	leading?: ReactNode;
}

const RISK_NOTE = (
	<p className="text-xs text-muted-foreground">
		Stop-distance risk excludes costs. Entry FX is historical and separate from
		exit FX. Balance is optional; review it at the original entry time.
	</p>
);

export function RiskFields({
	values,
	currency,
	portfolioId,
	onChange,
	isCompact = false,
	leading,
}: RiskFieldsProps) {
	const isRateShown = isEntryRateShown(values, currency);
	const [stop, ...rare] = FIELDS.filter(
		([name]) => name !== "entryQuoteToAccountRate" || isRateShown,
	).map(([name, label]) => (
		<RiskInput
			key={name}
			name={name}
			label={label}
			value={values[name] ?? ""}
			onChange={(value) => onChange({ [name]: value })}
		/>
	));
	const quoteInput = <ContractFields values={values} onChange={onChange} />;
	const summary = (
		<RiskSummary
			values={values}
			currency={currency}
			portfolioId={portfolioId}
			onChange={onChange}
		/>
	);
	if (!isCompact)
		return (
			<section className="space-y-3" aria-label="Original risk plan">
				{stop}
				{rare}
				{quoteInput}
				{summary}
				{RISK_NOTE}
			</section>
		);
	const hasRareValues = Boolean(
		values.entryQuoteToAccountRate || values.balanceAccount,
	);
	return (
		<section className="space-y-3" aria-label="Original risk plan">
			<div className="grid grid-cols-2 gap-3">
				{leading}
				{stop}
			</div>
			{quoteInput}
			{summary}
			<FoldedFields
				title={isRateShown ? "FX rate and balance" : "Balance"}
				isOpen={hasRareValues}
			>
				{rare}
				{RISK_NOTE}
			</FoldedFields>
		</section>
	);
}

/** The risk, the open trades and the rules of the account, from the same values. */
export function RiskSummary({
	values,
	currency,
	portfolioId,
	onChange,
	errorId,
	children,
}: Pick<RiskFieldsProps, "values" | "currency" | "portfolioId" | "onChange"> & {
	errorId?: string;
	children?: ReactNode;
}) {
	return (
		<>
			<RiskFigures values={values} currency={currency} errorId={errorId}>
				{portfolioId !== undefined && (
					<RiskAgainstAccount
						values={values}
						currency={currency}
						portfolioId={portfolioId}
						onSizeChange={(quantity) => onChange({ quantity })}
					/>
				)}
				{children}
			</RiskFigures>
			<OverallAfterTrade
				values={values}
				currency={currency}
				portfolioId={portfolioId}
			/>
			{portfolioId !== undefined && (
				<RuleCheckPreview
					values={values}
					portfolioId={portfolioId}
					onNoteChange={(ruleNote) => onChange({ ruleNote })}
				/>
			)}
		</>
	);
}

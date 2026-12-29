import { FoldedFields } from "@/components/folded-fields";
import { DeviceTimeHint } from "@/components/journal/device-time-hint";
import { RiskFields } from "@/components/journal/trade-risk-fields";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { resolveCommandSymbol } from "@/lib/commands/aliases";
import { FIELD_CLASS } from "@/lib/field-class";
import { contractPatch } from "@/lib/futures";
import { resolveInstrumentSpec } from "@/lib/instruments";
import { TradeSide } from "@/lib/trade";
import type { TradeCaptureValues } from "@/lib/trade-capture";

type TradeDraft = TradeCaptureValues;
/** The message of each field that the trader must correct. */
export type TradeErrors = Partial<Record<keyof TradeDraft, string>>;
const SELECT_CLASS = `w-full ${FIELD_CLASS}`;
export function TextField({
	id,
	label,
	value,
	onChange,
	isRequired = true,
	type = "text",
	error,
}: {
	id: string;
	label: string;
	value: string;
	onChange: (value: string) => void;
	isRequired?: boolean;
	type?: string;
	error?: string;
}) {
	const errorId = `${id}-error`;
	return (
		<div className="space-y-1.5">
			<Label htmlFor={id}>{label}</Label>
			<Input
				id={id}
				type={type}
				inputMode="decimal"
				value={value}
				onChange={(event) => onChange(event.target.value)}
				required={isRequired}
				aria-invalid={Boolean(error)}
				aria-describedby={error ? errorId : undefined}
			/>
			{error && (
				<p id={errorId} role="alert" className="text-sm text-warning">
					{error}
				</p>
			)}
		</div>
	);
}

export function TradeFields({
	id,
	draft,
	onChange,
	currency,
	portfolioId,
	errors,
}: {
	id: string;
	currency: string;
	portfolioId?: number;
	draft: TradeDraft;
	errors: TradeErrors;
	onChange: (patch: Partial<TradeDraft>) => void;
}) {
	const unit =
		resolveInstrumentSpec(resolveCommandSymbol(draft.symbol.trim()))
			.quantityUnit === "LOTS"
			? "lots"
			: "units";

	return (
		<>
			<div className="grid grid-cols-2 gap-3">
				<TextField
					id={`${id}-symbol`}
					label="Symbol"
					value={draft.symbol}
					error={errors.symbol}
					onChange={(symbol) =>
						onChange({ symbol, ...contractPatch(draft, draft.symbol, symbol) })
					}
				/>
				<div className="space-y-1.5">
					<Label htmlFor={`${id}-side`}>Side</Label>
					<select
						id={`${id}-side`}
						className={SELECT_CLASS}
						value={draft.side}
						onChange={(event) =>
							onChange({
								side:
									event.target.value === TradeSide.Short
										? TradeSide.Short
										: TradeSide.Long,
							})
						}
					>
						<option value={TradeSide.Long}>Long</option>
						<option value={TradeSide.Short}>Short</option>
					</select>
				</div>
			</div>
			<div className="grid grid-cols-2 gap-3">
				<TextField
					id={`${id}-entryPrice`}
					label="Entry price"
					value={draft.entryPrice}
					error={errors.entryPrice}
					onChange={(entryPrice) => onChange({ entryPrice })}
				/>
				<TextField
					id={`${id}-quantity`}
					label={`Quantity (${unit})`}
					value={draft.quantity}
					error={errors.quantity}
					onChange={(quantity) => onChange({ quantity })}
				/>
			</div>
			<RiskFields
				values={draft}
				currency={currency}
				portfolioId={portfolioId}
				onChange={onChange}
				isCompact
				leading={
					<TextField
						id={`${id}-targetPrice`}
						label="Planned target price (optional)"
						value={draft.targetPrice ?? ""}
						error={errors.targetPrice}
						onChange={(targetPrice) => onChange({ targetPrice })}
						isRequired={false}
					/>
				}
			/>
			<CommandCloseFields
				id={id}
				portfolioId={portfolioId}
				draft={draft}
				errors={errors}
				onChange={onChange}
			/>
		</>
	);
}

function CommandCloseFields({
	id,
	portfolioId,
	draft,
	errors,
	onChange,
}: {
	id: string;
	portfolioId?: number;
	draft: TradeDraft;
	errors: TradeErrors;
	onChange: (patch: Partial<TradeDraft>) => void;
}) {
	const hasExit = Boolean(draft.exitPrice || draft.exitDate || draft.fees);
	return (
		<FoldedFields
			title="Close the trade"
			hint="Leave closed to save an open trade"
			isOpen={hasExit}
		>
			<section aria-label="Optional closed trade" className="space-y-3">
				{(
					[
						["entryDate", "Entry date", "datetime-local"],
						["exitPrice", "Exit price", "text"],
						["exitDate", "Exit date", "datetime-local"],
						["fees", "Fees (account currency)", "text"],
						[
							"exitQuoteToAccountRate",
							"Exit FX rate (account money per quote unit)",
							"text",
						],
					] as const
				).map(([name, label, type]) => (
					<TextField
						key={name}
						id={`${id}-${name}`}
						label={label}
						type={type}
						isRequired={false}
						value={draft[name] ?? ""}
						error={errors[name]}
						onChange={(value) => onChange({ [name]: value })}
					/>
				))}
				<DeviceTimeHint portfolioId={portfolioId} />
			</section>
		</FoldedFields>
	);
}

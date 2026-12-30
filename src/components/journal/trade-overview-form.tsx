import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useId } from "react";
import {
	type FieldErrors,
	type UseFormRegister,
	useForm,
} from "react-hook-form";
import { z } from "zod";
import { FoldedFields } from "@/components/folded-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { useDayClock } from "@/hooks/use-day-clock";
import { zoneOffsetMs } from "@/lib/date";
import { invalidateTradeQueries } from "@/lib/query-keys";
import {
	TRADE_CONFIDENCE_LABEL,
	type Trade,
	TradeConfidence,
} from "@/lib/trade";
import {
	closeIssuesForUpdate,
	savedPointValue,
	unitOfTrade,
} from "@/lib/trade-update";
import { instantOf } from "@/lib/trading-day";
import { cn } from "@/lib/utils";
import { updateTrade } from "@/server/tradeActions";
import { UnsavedFactsDialog } from "./unsaved-facts-dialog";

const INPUT_CLASS = "bg-field text-sm";

const overviewSchema = z.object({
	entryPrice: z.string(),
	targetPrice: z.string().optional(),
	exitPrice: z.string().optional(),
	exitDate: z.string().optional(),
	exitQuoteToAccountRate: z.string().optional(),
	managementStopPrice: z.string().optional(),
	quantity: z.string(),
	fees: z.string().optional(),
	confidence: z.enum(TradeConfidence).optional(),
});
type OverviewValues = z.infer<typeof overviewSchema>;

function Field({
	label,
	className,
	error,
	children,
}: {
	label: string;
	className?: string;
	error?: string;
	children: (
		id: string,
		invalid?: { "aria-invalid": true; "aria-describedby": string },
	) => ReactNode;
}) {
	const id = useId();
	const errorId = `${id}-error`;
	return (
		<div className={cn("min-w-0 space-y-1.5", className)}>
			<Label htmlFor={id} className="text-xs text-muted-foreground">
				{label}
			</Label>
			{children(
				id,
				error
					? { "aria-invalid": true, "aria-describedby": errorId }
					: undefined,
			)}
			{error && (
				<p id={errorId} role="alert" className="text-sm text-warning">
					{error}
				</p>
			)}
		</div>
	);
}

function OptionSelect({
	id,
	value,
	onChange,
	placeholder,
	options,
}: {
	id: string;
	value: string;
	onChange: (value: string) => void;
	placeholder: string;
	options: { value: string; label: string }[];
}) {
	return (
		<Select value={value} onValueChange={onChange}>
			<SelectTrigger id={id} className="w-full">
				<SelectValue placeholder={placeholder} />
			</SelectTrigger>
			<SelectContent>
				{options.map((option) => (
					<SelectItem
						key={option.value}
						value={option.value}
						className="focus:bg-accent"
					>
						{option.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

/** What the clock of the account showed, in the form of a date field. */
const zonedInput = (date: Date | null | undefined, timeZone: string) =>
	date
		? new Date(date.getTime() + zoneOffsetMs(date, timeZone))
				.toISOString()
				.slice(0, 16)
		: "";

const valuesOf = (trade: Trade, timeZone: string): OverviewValues => ({
	entryPrice: trade.entryPrice ?? "",
	targetPrice: trade.targetPrice ?? "",
	exitPrice: trade.exitPrice ?? "",
	exitDate: zonedInput(trade.exitDate, timeZone),
	exitQuoteToAccountRate: trade.exitQuoteToAccountRate ?? "",
	managementStopPrice: trade.managementStopPrice ?? "",
	quantity: trade.quantity ?? "",
	fees: trade.fees ?? "",
	confidence: trade.confidence ?? undefined,
});

export function TradeOverviewForm({
	trade,
	onClose,
}: {
	trade: Trade;
	onClose: () => void;
}) {
	// React Compiler caches register("field") on the stable register identity,
	// so a new trade would keep the previous values in the DOM.
	"use no memo";

	const queryClient = useQueryClient();
	const { timeZone } = useDayClock(trade.portfolioId);
	const {
		register,
		handleSubmit,
		setValue,
		watch,
		setError,
		formState: { isDirty, errors },
	} = useForm<OverviewValues>({
		resolver: zodResolver(overviewSchema),
		values: valuesOf(trade, timeZone),
		// The strategy or a tag can save while the form is open. The typed values stay.
		resetOptions: { keepDirtyValues: true },
	});
	// The server refuses these for a position with fills and for a row of a grouped position.
	const hasFills = Boolean(trade.executionCount || trade.groupedIntoId);
	const isImported = Boolean(trade.importHash || trade.brokerSource);
	const save = useMutation({
		mutationFn: (changes: OverviewValues) =>
			updateTrade({
				data: {
					id: trade.id,
					expectedRevision: trade.editRevision,
					...changes,
				},
			}),
		onSuccess: async () => {
			await invalidateTradeQueries(queryClient);
			onClose();
		},
	});

	const submit = (values: OverviewValues) => {
		const changes = {
			...values,
			exitDate:
				values.exitDate &&
				overviewExitDate(values.exitDate, trade.exitDate, timeZone),
		};
		const issues = closeIssuesForUpdate(trade, changes);
		for (const [index, { field, message }] of issues.entries())
			if (field !== "entryDate")
				setError(field, { message }, { shouldFocus: index === 0 });
		if (!issues.length) save.mutate(changes);
	};

	return (
		<form
			onSubmit={handleSubmit(submit)}
			aria-label="Edit facts"
			className="space-y-4"
		>
			<UnsavedFactsDialog isUnsaved={isDirty} />
			<div className="grid grid-cols-2 gap-3">
				{!hasFills && (
					<PriceFields
						trade={trade}
						timeZone={timeZone}
						register={register}
						errors={errors}
					/>
				)}
				<Field label="Current target price">
					{(id) => (
						<Input
							id={id}
							type="number"
							min="0"
							step="any"
							{...register("targetPrice")}
							className={INPUT_CLASS}
						/>
					)}
				</Field>
				<Field label="Confidence">
					{(id) => (
						<OptionSelect
							id={id}
							value={watch("confidence") ?? ""}
							onChange={(value) =>
								setValue("confidence", value as TradeConfidence, {
									shouldDirty: true,
								})
							}
							placeholder="Select confidence"
							options={Object.values(TradeConfidence).map((value) => ({
								value,
								label: TRADE_CONFIDENCE_LABEL[value],
							}))}
						/>
					)}
				</Field>
			</div>
			{hasFills && (
				<p className="text-sm text-muted-foreground">
					{trade.groupedIntoId
						? "This row is a part of a position, so its prices, times, size and fees stay as they are."
						: "Prices, times, size and fees come from the fills of this trade."}
				</p>
			)}
			{!hasFills && isImported && (
				<p className="text-sm text-muted-foreground">
					{trade.pnlCalculationSnapshot
						? "Your file had no result, so JotTrade calculated it from the prices and the size. It stays the same when you change them here."
						: "Your broker reported the result of this trade. It stays the same when you change a price or the size here."}
				</p>
			)}
			<FoldedFields title="More fields" isOpen={hasAdvancedValues(trade)}>
				<div className="grid grid-cols-2 gap-3">
					<Field label="Management stop price">
						{(id) => (
							<Input
								id={id}
								{...register("managementStopPrice")}
								className={INPUT_CLASS}
							/>
						)}
					</Field>
					{!hasFills && (
						<Field label="Exit FX rate">
							{(id) => (
								<Input
									id={id}
									{...register("exitQuoteToAccountRate")}
									className={INPUT_CLASS}
								/>
							)}
						</Field>
					)}
				</div>
			</FoldedFields>
			{save.error && (
				<p role="alert" className="text-sm text-warning">
					{save.error.message}
				</p>
			)}
			<div className="flex items-center gap-2">
				<Button type="submit" disabled={save.isPending}>
					{save.isPending ? "Saving…" : "Save changes"}
				</Button>
				<Button
					type="button"
					variant="ghost"
					disabled={save.isPending}
					onClick={onClose}
				>
					Cancel
				</Button>
			</div>
		</form>
	);
}

/** The facts that a fill holds, for a trade that has none of its own. */
function PriceFields({
	trade,
	timeZone,
	register,
	errors,
}: {
	trade: Trade;
	timeZone: string;
	register: UseFormRegister<OverviewValues>;
	errors: FieldErrors<OverviewValues>;
}) {
	// React Compiler caches register("field") on the stable register identity.
	"use no memo";

	const lockId = useId();
	const isLocked = Boolean(trade.initialRiskSnapshot);
	const isManual = !trade.importHash && !trade.brokerSource;
	const pointValue = isManual && savedPointValue(trade);
	const unit = unitOfTrade(trade);
	return (
		<>
			<Field label="Entry price">
				{(id) => (
					<>
						<Input
							id={id}
							{...register("entryPrice")}
							readOnly={isLocked}
							aria-describedby={isLocked ? lockId : undefined}
							className={cn(
								INPUT_CLASS,
								isLocked && "bg-transparent px-0 text-muted-foreground",
							)}
						/>
						{isLocked && (
							<p id={lockId} className="text-xs text-muted-foreground">
								Change it with "Correct stop and target".
							</p>
						)}
					</>
				)}
			</Field>
			<Field label="Exit price" error={errors.exitPrice?.message}>
				{(id, invalid) => (
					<Input
						id={id}
						{...invalid}
						{...register("exitPrice")}
						className={INPUT_CLASS}
					/>
				)}
			</Field>
			<Field
				label={`Exit date (${timeZone})`}
				className="col-span-2"
				error={errors.exitDate?.message}
			>
				{(id, invalid) => (
					<Input
						id={id}
						{...invalid}
						type="datetime-local"
						{...register("exitDate")}
						className={INPUT_CLASS}
					/>
				)}
			</Field>
			<Field label={`Size (${unit})`}>
				{(id) => (
					<Input id={id} {...register("quantity")} className={INPUT_CLASS} />
				)}
			</Field>
			<Field label="Fees">
				{(id) => (
					<Input id={id} {...register("fees")} className={INPUT_CLASS} />
				)}
			</Field>
			{pointValue && (
				<p className="col-span-2 text-xs text-muted-foreground">
					{`Value of one point: ${Number(pointValue).toLocaleString("en-US")}. Change it with "Correct stop and target".`}
				</p>
			)}
		</>
	);
}

function hasAdvancedValues(trade: Trade) {
	return Boolean(trade.managementStopPrice || trade.exitQuoteToAccountRate);
}

function overviewExitDate(
	value: string,
	stored: Date | null | undefined,
	timeZone: string,
) {
	// The field has no seconds, so a time that did not change keeps the stored ones.
	if (stored && value === zonedInput(stored, timeZone))
		return stored.toISOString();
	return instantOf(Date.parse(`${value}Z`), timeZone).toISOString();
}

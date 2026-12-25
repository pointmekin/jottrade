import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useId } from "react";
import { useForm } from "react-hook-form";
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
import { NO_STRATEGY } from "@/lib/journal-search";
import { strategyLabel } from "@/lib/playbook";
import { invalidateTradeQueries, QueryKey } from "@/lib/query-keys";
import {
	TRADE_CONFIDENCE_LABEL,
	type Trade,
	TradeConfidence,
} from "@/lib/trade";
import { cn } from "@/lib/utils";
import { getStrategies } from "@/server/strategyActions";
import { updateTrade } from "@/server/tradeActions";
import { UnsavedFactsDialog } from "./unsaved-facts-dialog";

const INPUT_CLASS = "border-input bg-background text-sm";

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
	setupId: z.string().optional(),
});
type OverviewValues = z.infer<typeof overviewSchema>;

function Field({
	label,
	className,
	children,
}: {
	label: string;
	className?: string;
	children: (id: string) => ReactNode;
}) {
	const id = useId();
	return (
		<div className={cn("min-w-0 space-y-1.5", className)}>
			<Label htmlFor={id} className="text-xs text-muted-foreground">
				{label}
			</Label>
			{children(id)}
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
			<SelectTrigger id={id} className="w-full border-input bg-background">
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

const valuesOf = (trade: Trade): OverviewValues => ({
	entryPrice: trade.entryPrice ?? "",
	targetPrice: trade.targetPrice ?? "",
	exitPrice: trade.exitPrice ?? "",
	exitDate: trade.exitDate?.toISOString().slice(0, 16) ?? "",
	exitQuoteToAccountRate: trade.exitQuoteToAccountRate ?? "",
	managementStopPrice: trade.managementStopPrice ?? "",
	quantity: trade.quantity ?? "",
	fees: trade.fees ?? "",
	confidence: trade.confidence ?? undefined,
	setupId: trade.setupId?.toString() ?? NO_STRATEGY,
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
	const { data: strategies = [] } = useQuery({
		queryKey: [QueryKey.Strategies],
		queryFn: () => getStrategies(),
	});
	const {
		register,
		handleSubmit,
		setValue,
		watch,
		formState: { isDirty },
	} = useForm<OverviewValues>({
		resolver: zodResolver(overviewSchema),
		values: valuesOf(trade),
	});
	const save = useMutation({
		mutationFn: ({ setupId, ...values }: OverviewValues) =>
			updateTrade({
				data: {
					id: trade.id,
					expectedRevision: trade.editRevision,
					...values,
					exitDate: values.exitDate
						? overviewExitDate(values.exitDate, trade.exitDate)
						: undefined,
					setupId: setupId === NO_STRATEGY ? null : Number(setupId),
				},
			}),
		onSuccess: async () => {
			await invalidateTradeQueries(queryClient);
			onClose();
		},
	});

	return (
		<form
			onSubmit={handleSubmit((values) => save.mutate(values))}
			aria-label="Edit facts"
			className="space-y-4"
		>
			<UnsavedFactsDialog isUnsaved={isDirty} />
			<div className="grid grid-cols-2 gap-3">
				<Field label="Strategy">
					{(id) => (
						<OptionSelect
							id={id}
							value={watch("setupId") ?? NO_STRATEGY}
							onChange={(value) =>
								setValue("setupId", value, { shouldDirty: true })
							}
							placeholder="Select strategy"
							options={[
								{ value: NO_STRATEGY, label: "None" },
								...strategies
									.filter((s) => !s.archivedAt || s.id === trade.setupId)
									.map((s) => ({
										value: String(s.id),
										label: strategyLabel(s),
									})),
							]}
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
			<div className="grid grid-cols-2 gap-3">
				<Field label="Entry price">
					{(id) => (
						<Input
							id={id}
							{...register("entryPrice")}
							readOnly={Boolean(trade.initialRiskSnapshot)}
							className={INPUT_CLASS}
						/>
					)}
				</Field>
				<Field label="Exit price">
					{(id) => (
						<Input id={id} {...register("exitPrice")} className={INPUT_CLASS} />
					)}
				</Field>
				<Field label="Exit date (UTC)" className="col-span-2">
					{(id) => (
						<Input
							id={id}
							type="datetime-local"
							{...register("exitDate")}
							className={INPUT_CLASS}
						/>
					)}
				</Field>
				<Field label="Quantity">
					{(id) => (
						<Input id={id} {...register("quantity")} className={INPUT_CLASS} />
					)}
				</Field>
				<Field label="Fees">
					{(id) => (
						<Input id={id} {...register("fees")} className={INPUT_CLASS} />
					)}
				</Field>
				<Field label="Planned target price">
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
			</div>
			{trade.initialRiskSnapshot && (
				<p className="text-xs text-muted-foreground">
					Entry price is part of the original plan. Use Correct original plan to
					change it.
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
					<Field label="Exit FX rate">
						{(id) => (
							<Input
								id={id}
								{...register("exitQuoteToAccountRate")}
								className={INPUT_CLASS}
							/>
						)}
					</Field>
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

function hasAdvancedValues(trade: Trade) {
	return Boolean(trade.managementStopPrice || trade.exitQuoteToAccountRate);
}

function overviewExitDate(value: string, stored: Date | null | undefined) {
	if (stored && value === stored.toISOString().slice(0, 16))
		return stored.toISOString();
	return new Date(`${value}Z`).toISOString();
}

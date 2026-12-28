import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { type ComponentProps, type ReactNode, useEffect, useId } from "react";
import { type UseFormReturn, useWatch } from "react-hook-form";
import { PlaybookSummary } from "@/components/strategies/playbook-summary";
import {
	FormControl,
	FormField,
	FormItem,
	FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FIELD_CLASS } from "@/lib/field-class";
import { resolveInstrumentSpec } from "@/lib/instruments";
import { CLOSE_RULES } from "@/lib/log-trade";
import { QueryKey } from "@/lib/query-keys";
import { TradeSide } from "@/lib/trade";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import { getStrategies } from "@/server/strategyActions";

export type CaptureForm = UseFormReturn<TradeCaptureValues>;
const CORE_FIELDS = [
	["symbol", "Symbol", "text"],
	["entryDate", "Entry date", "datetime-local"],
	["entryPrice", "Entry price", "number"],
] as const;
type CaptureFieldName =
	| (typeof CORE_FIELDS)[number][0]
	| "quantity"
	| "targetPrice"
	| "exitPrice"
	| "exitDate"
	| "fees"
	| "exitQuoteToAccountRate";

export function CaptureField({
	form,
	name,
	label,
	type = "number",
	className,
	...input
}: {
	form: CaptureForm;
	name: CaptureFieldName;
	label: ReactNode;
} & Omit<ComponentProps<typeof Input>, "form" | "name">) {
	const id = useId();
	return (
		<FormField
			control={form.control}
			name={name}
			rules={CLOSE_RULES[name]}
			render={({ field }) => (
				<FormItem className={className}>
					<Label htmlFor={id}>{label}</Label>
					<FormControl>
						<Input
							{...input}
							className="dark:scheme-dark"
							{...field}
							id={id}
							value={field.value ?? ""}
							type={type}
							step="any"
						/>
					</FormControl>
					<FormMessage />
				</FormItem>
			)}
		/>
	);
}

export function TradeEntryFields({ form }: { form: CaptureForm }) {
	const sideId = useId();
	const symbol = useWatch({ control: form.control, name: "symbol" });
	const unit = resolveInstrumentSpec(symbol).quantityUnit.toLowerCase();
	return (
		<>
			{CORE_FIELDS.map(([name, label, type]) => (
				<CaptureField
					key={name}
					form={form}
					name={name}
					label={label}
					type={type}
				/>
			))}
			<FormField
				control={form.control}
				name="side"
				render={({ field }) => (
					<FormItem>
						<Label htmlFor={sideId}>Side</Label>
						<FormControl>
							<select
								id={sideId}
								value={field.value}
								onChange={field.onChange}
								className={`w-full ${FIELD_CLASS}`}
							>
								<option value={TradeSide.Long}>Long</option>
								<option value={TradeSide.Short}>Short</option>
							</select>
						</FormControl>
					</FormItem>
				)}
			/>
			<CaptureField form={form} name="quantity" label={`Quantity (${unit})`} />
			<CaptureField
				form={form}
				name="targetPrice"
				label="Planned target price"
			/>
		</>
	);
}

export function TradeStrategyField({ form }: { form: CaptureForm }) {
	const id = useId();
	const { data: strategies = [], isSuccess } = useQuery({
		queryKey: [QueryKey.Strategies],
		queryFn: () => getStrategies(),
	});
	const active = strategies.filter((strategy) => !strategy.archivedAt);
	const setupId = useWatch({ control: form.control, name: "setupId" });
	const selected = active.find((strategy) => strategy.id === setupId);
	const hasNone = isSuccess && !active.length;
	const isGone = isSuccess && Boolean(setupId) && !selected;
	useEffect(() => {
		if (isGone) form.setValue("setupId", null);
	}, [form, isGone]);
	return (
		<div className="space-y-2">
			<Label htmlFor={id}>Strategy</Label>
			<select
				id={id}
				value={setupId ?? ""}
				onChange={(event) =>
					form.setValue(
						"setupId",
						event.target.value ? Number(event.target.value) : null,
					)
				}
				disabled={hasNone}
				className={`w-full ${FIELD_CLASS}`}
			>
				<option value="">
					{hasNone ? "No strategies yet" : "No strategy"}
				</option>
				{active.map((strategy) => (
					<option key={strategy.id} value={strategy.id}>
						{strategy.name}
					</option>
				))}
			</select>
			{hasNone && (
				<Link to="/insights/strategies" className="text-sm underline">
					Create a strategy
				</Link>
			)}
			{selected && <PlaybookSummary key={selected.id} strategy={selected} />}
		</div>
	);
}

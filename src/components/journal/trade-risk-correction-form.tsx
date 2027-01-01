import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useWatch } from "react-hook-form";
import { DeviceTimeHint } from "@/components/journal/device-time-hint";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAccounts } from "@/hooks/use-accounts";
import { useContractForm } from "@/hooks/use-contract-form";
import { useMoney } from "@/hooks/use-money";
import { localDateTimeToIso, toDateTimeLocalValue } from "@/lib/date";
import { invalidateTradeQueries } from "@/lib/query-keys";
import type { Trade } from "@/lib/trade";
import {
	type TradeCaptureValues,
	tradeCaptureSchema,
} from "@/lib/trade-capture";
import { SpecSource } from "@/lib/trade-risk-schema";
import {
	closeIssuesForUpdate,
	hasFillFacts,
	savedMarket,
	savedPointValue,
} from "@/lib/trade-update";
import { correctTradeInitialRisk } from "@/server/tradeRiskActions";
import { TradeEntryFields } from "./trade-entry-fields";
import { RiskFields } from "./trade-risk-fields";

export function TradeRiskCorrectionForm({
	trade,
	onClose,
}: {
	trade: Trade;
	onClose: () => void;
}) {
	const { accounts } = useAccounts();
	const { exactMoney } = useMoney();
	const account = accounts.find((item) => item.id === trade.portfolioId);
	const snapshot = trade.initialRiskSnapshot;
	const [expectedRevision] = useState(trade.editRevision ?? 0);
	const [initialEntryDate] = useState(
		snapshot?.entryDate ?? trade.entryDate.toISOString(),
	);
	// The server refuses it for an imported trade and for a trade with fills.
	const canCorrectExecution = !trade.importHash && !hasFillFacts(trade);
	const client = useQueryClient();
	const id = useId();
	const [reason, setReason] = useState("");
	const [correctExecutionInputs, setCorrectExecutionInputs] = useState(false);
	const form = useContractForm(
		{
			resolver: zodResolver(tradeCaptureSchema),
			defaultValues: correctionValues(trade),
		},
		true,
	);
	const observed = useWatch({ control: form.control });
	const values = { ...form.getValues(), ...observed };
	const patch = (changes: Partial<TradeCaptureValues>) => {
		for (const [key, value] of Object.entries(changes))
			form.setValue(key as keyof TradeCaptureValues, value, {
				shouldValidate: true,
			});
	};
	const entryDateOf = ({ entryDate }: TradeCaptureValues) =>
		entryDate === toDateTimeLocalValue(new Date(initialEntryDate))
			? initialEntryDate
			: localDateTimeToIso(entryDate);
	const save = useMutation({
		mutationFn: (values: TradeCaptureValues) =>
			correctTradeInitialRisk({
				data: {
					...values,
					id: trade.id,
					expectedRevision,
					reason,
					correctExecutionInputs,
					entryDate: entryDateOf(values),
				},
			}),
		onSuccess: async () => {
			await invalidateTradeQueries(client);
			onClose();
		},
	});
	const submit = (values: TradeCaptureValues) => {
		const [issue] = correctExecutionInputs
			? closeIssuesForUpdate(trade, { entryDate: entryDateOf(values) })
			: [];
		if (issue)
			return form.setError(
				issue.field,
				{ message: issue.message },
				{ shouldFocus: true },
			);
		save.mutate(values);
	};
	return (
		<Form {...form}>
			<form
				className="space-y-4 border-t pt-4"
				onSubmit={form.handleSubmit(submit)}
			>
				<p className="text-sm">
					Review the actual original inputs. Current initial risk:{" "}
					{trade.initialRiskAmount
						? exactMoney(trade.initialRiskAmount)
						: "unavailable"}{" "}
					{snapshot?.accountCurrency ?? account?.currency}. Previous plans
					remain in history.
				</p>
				<fieldset disabled={save.isPending} className="space-y-4">
					<TradeEntryFields form={form} />
					<DeviceTimeHint portfolioId={trade.portfolioId} />
					<RiskFields
						values={values}
						currency={account?.currency ?? snapshot?.accountCurrency ?? "USD"}
						onChange={patch}
					/>
					<div className="space-y-1.5">
						<Label htmlFor={`${id}-reason`}>Correction reason</Label>
						<Input
							id={`${id}-reason`}
							required
							maxLength={500}
							value={reason}
							onChange={(e) => setReason(e.target.value)}
						/>
					</div>
					{canCorrectExecution && (
						<label className="flex items-center gap-2 text-sm">
							<input
								type="checkbox"
								checked={correctExecutionInputs}
								onChange={(e) => setCorrectExecutionInputs(e.target.checked)}
							/>
							Also correct recorded execution symbol, side, entry date/price and
							quantity
						</label>
					)}
					<p className="text-xs text-muted-foreground">
						Risk-only correction preserves execution and broker net P&L.{" "}
						{canCorrectExecution &&
							"Correcting execution can recalculate manual P&L using its separate saved exit FX context. "}
						A new value of one point always recalculates manual P&L.
					</p>
					{save.error && (
						<p role="alert" className="text-sm text-warning">
							{save.error.message}
						</p>
					)}
					<div className="flex gap-2">
						<Button type="button" variant="outline" onClick={onClose}>
							Cancel correction
						</Button>
						<Button type="submit" disabled={!account || !reason.trim()}>
							{save.isPending
								? "Correcting…"
								: "Confirm original-plan correction"}
						</Button>
					</div>
				</fieldset>
			</form>
		</Form>
	);
}

function correctionValues(trade: Trade): TradeCaptureValues {
	const snapshot = trade.initialRiskSnapshot;
	return {
		symbol: snapshot?.symbol ?? trade.symbol,
		side: snapshot?.side ?? trade.side,
		entryPrice: snapshot?.entryPrice ?? trade.entryPrice ?? "",
		quantity: snapshot?.quantity ?? trade.quantity ?? "",
		entryDate: toDateTimeLocalValue(
			new Date(snapshot?.entryDate ?? trade.entryDate),
		),
		targetPrice: trade.initialTargetPrice ?? trade.targetPrice ?? "",
		initialStopPrice: trade.initialStopPrice ?? "",
		entryQuoteToAccountRate: snapshot?.quoteToAccountRate ?? "",
		balanceAccount: snapshot?.balanceAccount ?? "",
		confirmedUnitQuoteCurrency:
			snapshot?.specSource === SpecSource.ConfirmedUnits
				? (snapshot.quoteCurrency ?? "")
				: "",
		pointValue: savedPointValue(trade) ?? "",
		market: "",
		sizeUnit: "",
		...savedMarket(trade),
		tickSize: snapshot?.tickSize ?? "",
	};
}

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";
import {
	contractDefaults,
	hasContractValues,
	type SavedSymbol,
} from "@/lib/contract";
import { toDateTimeLocalValue } from "@/lib/date";
import { TradeSide } from "@/lib/trade";
import {
	newTradeSchema,
	type TradeCaptureDraft,
	type TradeCaptureValues,
} from "@/lib/trade-capture";
import { useContractForm } from "./use-contract-form";
import { useSavedSymbols } from "./use-saved-symbols";

export type StartDraft = TradeCaptureDraft & {
	/** The trader typed some of these values in a form that is gone now. */
	isMoved?: boolean;
	/** The template behind these values. Null when the trader chose to start without one. */
	templateId?: number | null;
	/** The trader chose Closed, maybe before an exit is filled in. */
	isClosed?: boolean;
};

export function blankCapture(): TradeCaptureValues {
	return {
		symbol: "",
		side: TradeSide.Long,
		entryPrice: "",
		quantity: "",
		entryDate: toDateTimeLocalValue(new Date()),
		targetPrice: "",
		initialStopPrice: "",
		entryQuoteToAccountRate: "",
		balanceAccount: "",
		confirmedUnitQuoteCurrency: "",
		pointValue: "",
		market: "",
		sizeUnit: "",
		tickSize: "",
		exitPrice: "",
		exitDate: "",
		fees: "",
		notes: "",
		ruleNote: "",
		exitQuoteToAccountRate: "",
	};
}

function startValuesOf(
	initial: Partial<StartDraft>,
	saved?: SavedSymbol[],
): TradeCaptureValues {
	const values: TradeCaptureValues & Partial<StartDraft> = {
		...blankCapture(),
		...contractDefaults(initial.symbol ?? "", saved),
		...initial,
	};
	delete values.isMoved;
	delete values.templateId;
	delete values.isClosed;
	delete values.portfolioId;
	return values;
}

function patchForm(
	form: UseFormReturn<TradeCaptureValues>,
	changes: Partial<TradeCaptureValues>,
) {
	for (const [key, value] of Object.entries(changes))
		form.setValue(key as keyof TradeCaptureValues, value, {
			shouldValidate: true,
		});
}

/** The form, with the contract of its symbol filled in. */
export function useCaptureForm(start: Partial<StartDraft>) {
	const { data: saved } = useSavedSymbols();
	const startValues = (initial: Partial<StartDraft>) =>
		startValuesOf(initial, saved);
	const [isOwn] = useState(() => hasContractValues(start));
	const form = useContractForm(
		{
			resolver: zodResolver(newTradeSchema),
			defaultValues: startValues(start),
		},
		isOwn,
	);
	const patch = (changes: Partial<TradeCaptureValues>) =>
		patchForm(form, changes);
	return { form, patch, startValues };
}

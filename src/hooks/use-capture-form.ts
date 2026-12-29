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

/** `isMoved` marks values that came from the form of another account. */
export type StartDraft = TradeCaptureDraft & { isMoved?: boolean };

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

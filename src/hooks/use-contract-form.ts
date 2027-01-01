import { useEffect, useRef } from "react";
import { type UseFormProps, useForm } from "react-hook-form";
import {
	contractDefaults,
	type FilledContract,
	refillContract,
} from "@/lib/contract";
import { writeQuietly } from "@/lib/quiet-write";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import { useSavedSymbols } from "./use-saved-symbols";

/**
 * A trade form that fills the contract of the symbol while the trader types it, and again when the saved
 * symbols arrive. `isOwn` marks start values that came from a draft or a saved trade.
 */
export function useContractForm(
	options: UseFormProps<TradeCaptureValues>,
	isOwn: boolean,
) {
	const form = useForm<TradeCaptureValues>(options);
	const { data: saved } = useSavedSymbols();
	const filled = useRef<FilledContract>(null);
	useEffect(() => {
		const refill = () => {
			const values = form.getValues();
			const { symbol } = values;
			filled.current ??= {
				symbol,
				facts: isOwn ? null : contractDefaults(symbol),
			};
			const next = refillContract(filled.current, symbol, values, saved ?? []);
			if (!next) return;
			// Each write below calls this function again.
			filled.current = next.filled;
			writeQuietly(form, () => {
				for (const [key, value] of Object.entries(next.patch))
					form.setValue(key as keyof typeof next.patch, value, {
						shouldValidate: true,
					});
			});
		};
		refill();
		const subscription = form.watch(refill);
		return () => subscription.unsubscribe();
	}, [form, isOwn, saved]);
	return form;
}

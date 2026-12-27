import { useEffect } from "react";
import type { UseFormReturn } from "react-hook-form";
import { contractPatch } from "@/lib/futures";
import type { TradeCaptureValues } from "@/lib/trade-capture";

/** Fills the point value and the currency when the trader types the symbol of a future. */
export function useContractDefaults(form: UseFormReturn<TradeCaptureValues>) {
	useEffect(() => {
		let symbol = form.getValues("symbol");
		const subscription = form.watch((_, { name }) => {
			const values = form.getValues();
			const previous = symbol;
			symbol = values.symbol;
			if (name !== "symbol") return;
			const patch = contractPatch(values, previous, values.symbol);
			for (const [key, value] of Object.entries(patch))
				form.setValue(key as keyof typeof patch, value, {
					shouldValidate: true,
				});
		});
		return () => subscription.unsubscribe();
	}, [form]);
}

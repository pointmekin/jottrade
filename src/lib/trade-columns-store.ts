import { create } from "zustand";
import { persist } from "zustand/middleware";

type TradeColumnsState = {
	hasMoreColumns: boolean;
	setHasMoreColumns: (hasMoreColumns: boolean) => void;
};

/** The columns of the Trades list, kept on this device. */
export const useTradeColumnsStore = create<TradeColumnsState>()(
	persist(
		(set) => ({
			hasMoreColumns: false,
			setHasMoreColumns: (hasMoreColumns) => set({ hasMoreColumns }),
		}),
		{ name: "jottrade.trade-columns", version: 1 },
	),
);

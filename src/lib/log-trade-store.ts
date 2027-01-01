import { create } from "zustand";
import type { TradeCaptureDraft } from "./trade-capture";

/** A part of the page asks the one "Log trade" panel in the page bar to open with these values. */
export const useLogTradeStore = create<{ asked?: TradeCaptureDraft }>()(
	() => ({}),
);

export const openLogTrade = (values: TradeCaptureDraft) =>
	useLogTradeStore.setState({ asked: { ...values } });

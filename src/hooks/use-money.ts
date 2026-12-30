import { createContext, useContext } from "react";
import { HIDDEN_MONEY, SHOWN_MONEY } from "@/lib/currency";

/** True inside the app while "Hide amounts" is on. The landing page is outside, so its sample amounts always show. */
export const HiddenAmountsContext = createContext(false);

/** How an amount shows on this screen. Use it for each amount, so that "Hide amounts" hides it. */
export function useMoney() {
	return useContext(HiddenAmountsContext) ? HIDDEN_MONEY : SHOWN_MONEY;
}

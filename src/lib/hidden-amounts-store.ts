import { toast } from "sonner";
import { create } from "zustand";
import { persist } from "zustand/middleware";

type HiddenAmountsState = {
	isHidden: boolean;
	setIsHidden: (isHidden: boolean) => void;
};

/** "Hide amounts", kept on this device. It reads the choice before the first render, so no amount shows first. */
export const useHiddenAmountsStore = create<HiddenAmountsState>()(
	persist(
		(set) => ({
			isHidden: false,
			setIsHidden: (isHidden) => {
				// A message on the screen keeps its text, and that can hold an amount.
				if (isHidden) toast.dismiss();
				set({ isHidden });
			},
		}),
		{ name: "jottrade.hidden-amounts", version: 1 },
	),
);

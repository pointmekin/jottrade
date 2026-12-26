import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
	type CatchUpAnswer,
	type CatchUpRound,
	newRound,
	type Said,
	withAnswer,
	withFailure,
	withLater,
	withoutLastAnswer,
} from "./catch-up";

export const catchUpKey = (userId: string, portfolioId: number) =>
	`${userId}:${portfolioId}`;

/** Where the cross goes. */
export type CatchUpStart = { to: string; search?: Record<string, unknown> };

type RoundState = {
	rounds: Record<string, CatchUpRound>;
	startedFrom: CatchUpStart;
	/** False when the trader went to another page while an answer is on its way. */
	isShown: boolean;
	setIsShown: (isShown: boolean) => void;
	setStartedFrom: (from: CatchUpStart) => void;
	start: (key: string) => void;
	answer: (
		key: string,
		tradeId: number,
		answer: CatchUpAnswer,
		said: Said,
	) => void;
	say: (key: string, tradeId: number, said: Said) => void;
	undo: (key: string) => void;
	bringBack: (key: string, tradeId: number, reason: string) => void;
};

const FIRST_ROUND = newRound(0);

export const roundIn = (rounds: Record<string, CatchUpRound>, key: string) =>
	rounds[key] ?? FIRST_ROUND;

/** The round lives as long as the page, so a visit to the trade page comes back to the same card. */
export const useCatchUpStore = create<RoundState>()((set) => {
	const change = (key: string, next: (round: CatchUpRound) => CatchUpRound) =>
		set(({ rounds }) => ({
			rounds: { ...rounds, [key]: next(roundIn(rounds, key)) },
		}));
	return {
		rounds: {},
		startedFrom: { to: "/reviews" },
		isShown: false,
		setIsShown: (isShown) => set({ isShown }),
		setStartedFrom: (startedFrom) => set({ startedFrom }),
		start: (key) => change(key, ({ id }) => newRound(id + 1)),
		answer: (key, tradeId, answer, said) =>
			change(key, (round) => withAnswer(round, tradeId, answer, said)),
		say: (key, tradeId, said) =>
			change(key, (round) => ({
				...round,
				said: { ...round.said, [tradeId]: said },
			})),
		undo: (key) => change(key, withoutLastAnswer),
		bringBack: (key, tradeId, reason) =>
			change(key, (round) => withFailure(round, tradeId, reason)),
	};
});

type DeviceState = {
	/** By account. The server puts these behind the new trades. */
	later: Record<string, number[]>;
	/** The hint under the buttons goes away after the first answer, for good. */
	knowsSwipe: boolean;
	keepForLater: (key: string, tradeId: number) => void;
	forgetLater: (key: string, tradeId: number) => void;
	learnSwipe: () => void;
};

export const useCatchUpDevice = create<DeviceState>()(
	persist(
		(set) => ({
			later: {},
			knowsSwipe: false,
			keepForLater: (key, tradeId) =>
				set(({ later }) => ({
					later: { ...later, [key]: withLater(later[key] ?? [], tradeId) },
				})),
			forgetLater: (key, tradeId) =>
				set(({ later }) => ({
					later: {
						...later,
						[key]: (later[key] ?? []).filter((id) => id !== tradeId),
					},
				})),
			learnSwipe: () => set({ knowsSwipe: true }),
		}),
		{ name: "jottrade.catch-up", version: 1 },
	),
);

export const laterIds = (key: string) =>
	useCatchUpDevice.getState().later[key] ?? [];

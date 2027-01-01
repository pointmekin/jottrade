import { z } from "zod";
import type { FormatMoney } from "./currency";
import { RiskRuleKind, type RuleResult } from "./risk-rule-evaluation";
import { addPricesText } from "./risk-rule-format";
import {
	isSameMistake,
	MISTAKES,
	mistakeLabel,
	mistakesOf,
	mistakesText,
} from "./trade";

/** In the address of a trade page that a card opened. */
export const CATCH_UP = "catch-up";
export const CATCH_UP_ROUND_SIZE = 10;
const LATER_LIMIT = 500;

/** The trades that the trader keeps for later on this device, the last one at the end. */
export const laterIdsSchema = z
	.array(z.number().int().positive())
	.max(LATER_LIMIT);

export const CatchUpAnswer = { Reviewed: "reviewed", Later: "later" } as const;
export type CatchUpAnswer = (typeof CatchUpAnswer)[keyof typeof CatchUpAnswer];

/** Right is done and left is later, as a finger moves. */
export const Direction = { Right: 1, Left: -1 } as const;
export type Direction = (typeof Direction)[keyof typeof Direction];

export const DIRECTION_OF: Record<CatchUpAnswer, Direction> = {
	[CatchUpAnswer.Reviewed]: Direction.Right,
	[CatchUpAnswer.Later]: Direction.Left,
};
export const answerOf = (direction: Direction) =>
	direction === Direction.Right ? CatchUpAnswer.Reviewed : CatchUpAnswer.Later;

/** The words of the trader on one card, as they were when the card left. */
export type Said = { note: string | null; mistake: string };

export type CatchUpRound = {
	/** Changes with each round, so a new round reads new trades. */
	id: number;
	/** The last answer is at the end. Undo takes it away. */
	answers: { tradeId: number; answer: CatchUpAnswer }[];
	said: Record<number, Said>;
	/** Why a card came back. */
	failures: Record<number, string>;
};

export const newRound = (id: number): CatchUpRound => ({
	id,
	answers: [],
	said: {},
	failures: {},
});

export const answerIn = (round: CatchUpRound, tradeId: number) =>
	round.answers.find((one) => one.tradeId === tradeId)?.answer;

const without = <Value>(record: Record<number, Value>, key: number) =>
	Object.fromEntries(
		Object.entries(record).filter(([one]) => Number(one) !== key),
	) as Record<number, Value>;

const withoutAnswer = (round: CatchUpRound, tradeId: number) =>
	round.answers.filter((one) => one.tradeId !== tradeId);

export const withAnswer = (
	round: CatchUpRound,
	tradeId: number,
	answer: CatchUpAnswer,
	said: Said,
): CatchUpRound => ({
	...round,
	answers: [...withoutAnswer(round, tradeId), { tradeId, answer }],
	said: { ...round.said, [tradeId]: said },
	failures: without(round.failures, tradeId),
});

export const withoutLastAnswer = (round: CatchUpRound): CatchUpRound => ({
	...round,
	answers: round.answers.slice(0, -1),
});

/** The answer did not reach the server, so the card is in front again and says why. */
export const withFailure = (
	round: CatchUpRound,
	tradeId: number,
	reason: string,
): CatchUpRound => ({
	...round,
	answers: withoutAnswer(round, tradeId),
	failures: { ...round.failures, [tradeId]: reason },
});

/** The newest ones stay when the list is full. */
export const withLater = (later: number[], tradeId: number) =>
	[...later.filter((id) => id !== tradeId), tradeId].slice(-LATER_LIMIT);

/** Before a trader chose any: what goes wrong most often comes first. */
const USUAL_ORDER = [
	"Moved stop",
	"Chased",
	"Early exit",
	"Oversized",
	"Averaged down",
	"FOMO",
	"Revenge trading",
	"Late exit",
	"No trading plan",
];

/** The mistakes on the list, the ones that this trader chooses most first. */
export function mistakesByUse(
	used: { mistake: string | null; count: number }[],
) {
	const counts = new Map<string, number>();
	for (const { mistake, count } of used)
		for (const word of mistakesOf(mistake)) {
			const name = mistakeLabel(word);
			counts.set(name, (counts.get(name) ?? 0) + count);
		}
	const usesOf = (word: string) => counts.get(mistakeLabel(word)) ?? 0;
	const placeOf = (word: string) => USUAL_ORDER.indexOf(mistakeLabel(word));
	return [...MISTAKES].sort(
		(a, b) => usesOf(b) - usesOf(a) || placeOf(a) - placeOf(b),
	);
}

const SHORT_LIST = 5;

/**
 * The mistakes on a card. The short list has five, and a chosen one from the
 * longer list takes the last place that is not chosen.
 */
export function mistakesOnCard(
	order: string[],
	chosen: string[],
	isAll: boolean,
) {
	const has = (list: string[], word: string) =>
		list.some((one) => isSameMistake(one, word));
	// An import can hold a word that is not on the list.
	const all = [...order, ...chosen.filter((word) => !has(order, word))];
	if (isAll) return { words: all, moreCount: 0 };
	const words = all.slice(0, SHORT_LIST);
	for (const word of all.slice(SHORT_LIST)) {
		if (!has(chosen, word)) continue;
		const place = words.map((one) => has(chosen, one)).lastIndexOf(false);
		if (place >= 0) words.splice(place, 1);
		words.push(word);
	}
	return { words, moreCount: all.length - words.length };
}

/** The mistakes after another word: "Short, moved stop". FOMO keeps its capitals. */
export const withMistakes = (word: string, mistakes: string[]) =>
	[
		word,
		...mistakes
			.map(mistakeLabel)
			.map((name) => (name === "FOMO" ? name : name.toLowerCase())),
	].join(", ");

export const saidSomething = (said: Said | undefined) =>
	Boolean(said?.note || mistakesText(said?.mistake));

const MINUTE_MS = 60_000;

function cooldownSentence({ actual, limit, until }: RuleResult, entry: Date) {
	const losses = actual === 1 ? "a loss" : `${actual} losses in a row`;
	const rule = `Your rule is ${limit} min.`;
	if (!until || limit === null) return `You entered soon after ${losses}.`;
	const left = (Date.parse(until) - entry.getTime()) / MINUTE_MS;
	const waited = Math.max(0, Math.floor(limit - left));
	return waited < 1
		? `You entered under 1 min after ${losses}. ${rule}`
		: `You entered ${waited} min after ${losses}. ${rule}`;
}

/** A broken rule as a fact about a trade in the past, with the value and the limit. */
export function brokenRuleSentence(
	result: RuleResult,
	entryDate: Date | string,
	currency: string,
	formatMoney: FormatMoney,
) {
	const { kind, actual, limit } = result;
	const money = (value: number | null) => formatMoney(value ?? 0, currency);
	switch (kind) {
		case RiskRuleKind.RequiredStop:
			return "You logged this trade with no stop. Your rule needs one.";
		case RiskRuleKind.TradeRiskAmount:
			return `You risked ${money(actual)}. Your rule is ${money(limit)}.`;
		case RiskRuleKind.TradeRiskPercent:
			return `You risked ${(actual ?? 0).toFixed(2)}%. Your rule is ${limit}%.`;
		case RiskRuleKind.DailyLoss:
			return `Your loss that day was ${money(actual)}. Your rule is ${money(limit)}.`;
		case RiskRuleKind.DailyTradeCount:
			return `This was trade ${actual} of the day. Your rule is ${limit}.`;
		case RiskRuleKind.Cooldown:
			return cooldownSentence(result, new Date(entryDate));
		case RiskRuleKind.LosingAdd:
			return `You added to a losing trade: ${addPricesText(result)}. Your rule is not to add.`;
		case RiskRuleKind.OpenPositions:
			return `This was open position ${actual} for the symbol and side. Your rule is ${limit}.`;
	}
}

/** The card follows the finger. These say when a swipe counts. */
const SWIPE = { share: 0.32, flickSpeed: 0.5, flickDistance: 48, turn: 5 };
export const SWIPE_START = 10;
/** The phone uses a touch from the edge for its own back gesture. */
export const SWIPE_EDGE = 24;
export const SWIPE_LEAVE_MS = 220;

export const swipeView = (dx: number, width: number) => {
	const progress = Math.min(1, Math.abs(dx) / (width * SWIPE.share));
	return { progress, isFar: progress === 1, turn: (dx / width) * SWIPE.turn };
};

/** The front card, `dx` pixels from its place. */
export const frontPose = (dx = 0, turn = 0) => ({
	transform: `translateX(${dx}px) rotate(${turn}deg)`,
});

/** The card behind: `rise` goes from 0 to 1, where it lies in the place of the front card. */
export const behindPose = (rise = 0) => ({
	transform: `translateY(${(1 - rise) * 10}px) scale(${0.96 + 0.04 * rise})`,
});
export const behindOpacity = (rise = 0) => 0.35 + 0.65 * rise;

/** `speed` is in pixels for each millisecond, and has the sign of its direction. */
export const swipeCounts = (dx: number, width: number, speed: number) =>
	swipeView(dx, width).isFar ||
	(Math.abs(speed) > SWIPE.flickSpeed &&
		Math.abs(dx) > SWIPE.flickDistance &&
		speed * dx > 0);

const SMALLEST_BAR = 0.3;

/** How tall each bar of the strip is, from 0 to 1. The root keeps a small result in view. */
export function barHeights(results: number[]) {
	const most = Math.max(...results.map(Math.abs), 0);
	return results.map((result) =>
		most === 0
			? SMALLEST_BAR
			: Math.max(SMALLEST_BAR, Math.sqrt(Math.abs(result) / most)),
	);
}

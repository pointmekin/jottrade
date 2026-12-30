import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { TraderNote } from "@/components/trader-note";
import { Button } from "@/components/ui/button";
import { type CatchUpScope, useCatchUpEnd } from "@/hooks/use-catch-up";
import { useCurrency } from "@/hooks/use-currency";
import { useIsAnswerPending } from "@/hooks/use-is-answer-pending";
import { useMoney } from "@/hooks/use-money";
import {
	answerIn,
	CATCH_UP_ROUND_SIZE,
	CatchUpAnswer,
	type CatchUpRound,
	saidSomething,
	withMistakes,
} from "@/lib/catch-up";
import { catchUpKey, useCatchUpStore } from "@/lib/catch-up-store";
import { nextDayKey } from "@/lib/date";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { ReviewKind } from "@/lib/review";
import { reviewRowLabel } from "@/lib/review-period";
import { plural } from "@/lib/risk-rule-format";
import { mistakesOf, TRADE_SIDE_LABEL } from "@/lib/trade";
import { cn } from "@/lib/utils";
import type { CatchUpRoundData, CatchUpTrade } from "@/server/catchUpActions";
import { CatchUpFoot, FOOT_BUTTON, OfflineNote } from "./catch-up-foot";
import { ResultStrip, type StripBar } from "./result-strip";

function titleOf(reviewed: number, total: number, waiting: number) {
	if (total > 0 && reviewed === 0) return "Nothing reviewed this time";
	return waiting > 0 ? "Done for now" : "You are caught up";
}

function countText(reviewed: number, total: number) {
	const later = total - reviewed;
	if (total === 0) return "No trade waits for a review.";
	if (reviewed === 0)
		return total === 1
			? "The trade is still here for later."
			: `All ${total} trades are still here for later.`;
	const done = `${plural(reviewed, "trade")} reviewed`;
	return later ? `${done}, ${later} kept for later.` : `${done}.`;
}

/** Only the trades with a note or a mistake. No totals: this is not a score. */
function WhatYouSaid({
	cards,
	round,
}: {
	cards: CatchUpTrade[];
	round: CatchUpRound;
}) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const withWords = cards.filter(({ id }) => saidSomething(round.said[id]));
	if (withWords.length === 0) return null;
	return (
		<ul aria-label="What you said" className="mt-5 space-y-3 text-sm">
			{withWords.map((trade) => {
				const { note, mistake } = round.said[trade.id];
				const result = Number(trade.netPnl ?? 0);
				return (
					<li
						key={trade.id}
						className="rounded-lg border border-edge bg-card p-4"
					>
						<p className="flex justify-between gap-3">
							<span className="min-w-0">
								{trade.symbol}{" "}
								<span className="text-muted-foreground">
									{withMistakes(
										TRADE_SIDE_LABEL[trade.side],
										mistakesOf(mistake),
									)}
								</span>
							</span>
							<span className={METRIC_TONE_CLASS[toneOf(result)]}>
								{formatMoney(result, currency, { signed: result !== 0 })}
							</span>
						</p>
						{note && (
							<TraderNote label="Your note" className="mt-3">
								{note}
							</TraderNote>
						)}
					</li>
				);
			})}
		</ul>
	);
}

type End = NonNullable<ReturnType<typeof useCatchUpEnd>["data"]>;

function waitingText({ waiting, arrived }: End) {
	if (arrived === waiting) return `${plural(arrived, "new trade")} arrived.`;
	const older = waiting - arrived;
	const lead = `${plural(older, "older trade")} ${older === 1 ? "is" : "are"} still waiting`;
	return arrived ? `${lead}, and ${arrived} new arrived.` : `${lead}.`;
}

/** The first true thing gets the one filled button. Close is always there. */
function NextStep({
	end,
	isLoading,
	scope: { userId, portfolioId },
}: {
	end: End | undefined;
	isLoading: boolean;
	scope: CatchUpScope;
}) {
	const { start, startedFrom } = useCatchUpStore();
	const close = (isFilled: boolean) => (
		<Button
			asChild
			variant={isFilled ? "default" : "outline"}
			className={cn(FOOT_BUTTON, "w-full")}
		>
			<Link {...startedFrom}>Close</Link>
		</Button>
	);
	const pair = (text: string, action: React.ReactNode) => (
		<>
			<p className="mb-2.5 text-sm">{text}</p>
			<div className="grid grid-cols-[1fr_1.5fr] gap-2">
				{close(false)}
				{action}
			</div>
		</>
	);
	if (end?.readyDay) {
		const { readyDay: day } = end;
		const label = reviewRowLabel(
			{ start: day, endExclusive: nextDayKey(day) },
			day,
		);
		return pair(
			`Every trade of ${label} is reviewed. What is left is one promise.`,
			<Button asChild className={FOOT_BUTTON}>
				<Link
					to="/reviews"
					search={{
						kind: ReviewKind.Daily,
						day,
						start: day,
						account: portfolioId,
					}}
				>
					<span className="truncate">Finish {label}</span>
				</Link>
			</Button>,
		);
	}
	if (end && end.waiting > 0)
		return pair(
			waitingText(end),
			<Button
				className={FOOT_BUTTON}
				onClick={() => start(catchUpKey(userId, portfolioId))}
			>
				{end.arrived === end.waiting
					? "Show them"
					: `Show ${Math.min(CATCH_UP_ROUND_SIZE, end.waiting)} more`}
			</Button>,
		);
	return close(!isLoading);
}

export function CatchUpEnd({
	scope,
	data,
	round,
	bars,
}: {
	scope: CatchUpScope;
	data: CatchUpRoundData;
	round: CatchUpRound;
	bars: StripBar[];
}) {
	const { cards, moreCount } = data;
	const isSaved = !useIsAnswerPending();
	const end = useCatchUpEnd(scope, data, round, isSaved);
	const title = useRef<HTMLHeadingElement>(null);
	useEffect(() => title.current?.focus({ preventScroll: true }), []);
	const reviewed = cards.filter(
		({ id }) => answerIn(round, id) === CatchUpAnswer.Reviewed,
	).length;
	return (
		<>
			<main className="min-h-0 w-full max-w-[552px] flex-1 self-center overflow-y-auto px-4 pt-3 pb-5">
				{bars.length > 0 && (
					<ResultStrip bars={bars} size="large" className="mb-5" />
				)}
				<h1
					ref={title}
					tabIndex={-1}
					className="text-2xl font-medium tracking-[-0.01em] outline-none"
				>
					{titleOf(reviewed, cards.length, end.data?.waiting ?? moreCount)}
				</h1>
				<p className="mt-0.5 text-sm text-muted-foreground">
					{countText(reviewed, cards.length)}
				</p>
				<WhatYouSaid cards={cards} round={round} />
			</main>
			<CatchUpFoot>
				<OfflineNote />
				<NextStep
					end={end.data}
					isLoading={end.isPending && !end.isError}
					scope={scope}
				/>
			</CatchUpFoot>
		</>
	);
}

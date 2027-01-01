import { ChevronRight } from "lucide-react";
import { type Ref, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useChallenge } from "@/hooks/use-challenge";
import { useMoney } from "@/hooks/use-money";
import { type ChallengeForm, toChallengeRules } from "@/lib/challenge-form";
import {
	type ChallengeOutcome,
	type ChallengeStart,
	startsWith,
} from "@/lib/challenge-test";
import {
	CHALLENGE_LIMITS,
	countText,
	dayLabel,
	FIRM_NOTE,
	fewDaysText,
	OUTCOME_LABEL,
	rulesText,
	SHARED_DAYS_NOTE,
	startText,
	usualDaysText,
} from "@/lib/challenge-text";
import { plural } from "@/lib/risk-rule-format";
import { dayEndsText } from "@/lib/trading-day";
import { cn } from "@/lib/utils";
import type { ChallengeResult } from "@/server/challengeActions";
import type { AccountRecord } from "@/server/portfolioActions";
import { ChallengeStartDetail } from "./challenge-start";

const PAGE = 20;

type OpenStart = {
	openStart: string | undefined;
	onOpenStart: (day: string | undefined) => void;
};
type Tried = { account: AccountRecord; limits: ChallengeForm };

const Chevron = ({ isOpen }: { isOpen: boolean }) => (
	<ChevronRight
		className={cn(
			"size-4 shrink-0 text-muted-foreground transition-transform duration-200 ease-smooth motion-reduce:transition-none",
			isOpen && "rotate-90",
		)}
	/>
);

const ROW =
	"flex min-h-[35px] w-full items-center gap-2 rounded-md px-1 text-left text-sm hover:bg-hover focus-visible:-outline-offset-2 pointer-coarse:min-h-10";

function StartRow({
	start,
	openStart,
	onOpenStart,
	isReturn,
	...tried
}: Tried &
	OpenStart & {
		start: ChallengeStart;
		/** The page comes back from a trade of this start. */
		isReturn: boolean;
	}) {
	const isOpen = openStart === start.day;
	const ref = useRef<HTMLLIElement>(null);

	useEffect(() => {
		if (isReturn) ref.current?.scrollIntoView({ block: "start" });
	}, [isReturn]);

	return (
		<li ref={ref} className="scroll-mt-28">
			<button
				type="button"
				aria-expanded={isOpen}
				onClick={() => onOpenStart(isOpen ? undefined : start.day)}
				className={ROW}
			>
				<Chevron isOpen={isOpen} />
				<span className="min-w-14 shrink-0">{dayLabel(start.day)}</span>
				<span className="min-w-0 text-muted-foreground">
					{startText(start)}
				</span>
			</button>
			{isOpen && <ChallengeStartDetail {...tried} start={start} />}
		</li>
	);
}

function OutcomeGroup({
	outcome,
	starts,
	openStart,
	...rest
}: Tried &
	OpenStart & { outcome: ChallengeOutcome; starts: ChallengeStart[] }) {
	const listId = useId();
	const openIndex = starts.findIndex(({ day }) => day === openStart);
	const [isOpen, setIsOpen] = useState(openIndex >= 0);
	const [returnDay, setReturnDay] = useState(isOpen ? openStart : undefined);
	const [shown, setShown] = useState(() => Math.max(PAGE, openIndex + 1));
	return (
		<li>
			<button
				type="button"
				aria-expanded={isOpen}
				aria-controls={isOpen ? listId : undefined}
				onClick={() => {
					setIsOpen(!isOpen);
					setReturnDay(undefined);
				}}
				className={ROW}
			>
				<Chevron isOpen={isOpen} />
				<span className="flex-1">{OUTCOME_LABEL[outcome]}</span>
				<span className="tabular-nums">{plural(starts.length, "start")}</span>
			</button>
			{isOpen && (
				<div id={listId} className="pb-3 pl-5">
					<ul aria-label={OUTCOME_LABEL[outcome]}>
						{starts.slice(0, shown).map((start) => (
							<StartRow
								key={start.day}
								start={start}
								openStart={openStart}
								isReturn={start.day === returnDay}
								{...rest}
							/>
						))}
					</ul>
					{starts.length > shown && (
						<Button
							variant="outline"
							className="mt-2"
							onClick={() => setShown(shown + PAGE)}
						>
							Show {Math.min(PAGE, starts.length - shown)} more
						</Button>
					)}
				</div>
			)}
		</li>
	);
}

function Counts({
	starts,
	...rest
}: Tried & OpenStart & { starts: ChallengeStart[] }) {
	const text = countText(starts);
	return (
		<>
			<div className="space-y-1">
				<p className="text-2xl font-medium text-balance">{text.reached}</p>
				{text.others && <p className="text-base">{text.others}</p>}
				<p className="text-sm text-muted-foreground">{usualDaysText(starts)}</p>
			</div>
			<p className="max-w-prose text-sm">
				{SHARED_DAYS_NOTE} {FIRM_NOTE}
			</p>
			<ul aria-label="Starts by how they ended">
				{(Object.keys(OUTCOME_LABEL) as ChallengeOutcome[]).map((outcome) => {
					const found = startsWith(starts, outcome);
					return (
						found.length > 0 && (
							<OutcomeGroup
								key={outcome}
								outcome={outcome}
								starts={found}
								{...rest}
							/>
						)
					);
				})}
			</ul>
		</>
	);
}

function Answer({
	result,
	...rest
}: Tried & OpenStart & { result: ChallengeResult }) {
	const { account, limits } = rest;
	const { formatMoney } = useMoney();
	const rules = toChallengeRules(limits);
	const { starts, dayCount, firstDay, lastDay, clock } = result;
	return (
		<>
			{starts ? (
				<Counts starts={starts} {...rest} />
			) : (
				<div className="space-y-1">
					<p className="text-2xl font-medium">Few days</p>
					<p className="text-base">{fewDaysText(dayCount)}</p>
					<p className="text-sm">{FIRM_NOTE}</p>
				</div>
			)}
			<div className="space-y-1">
				<h4 className="text-base font-medium">What it used</h4>
				<ul className="max-w-prose space-y-1 text-sm text-muted-foreground">
					<li>
						{account.name}
						{firstDay && lastDay
							? `, ${plural(dayCount, "trading day")} from ${dayLabel(firstDay)} to ${dayLabel(lastDay)}.`
							: "."}{" "}
						A day ends {dayEndsText([clock])}.
					</li>
					{rulesText(rules, (value) =>
						formatMoney(value, account.currency ?? undefined),
					).map((line) => (
						<li key={line}>{line}</li>
					))}
				</ul>
			</div>
			<div className="space-y-1">
				<h4 className="text-base font-medium">What it cannot know</h4>
				<ul className="max-w-prose list-disc space-y-1 pl-4 text-sm text-muted-foreground">
					{CHALLENGE_LIMITS.map((line) => (
						<li key={line}>{line}</li>
					))}
				</ul>
			</div>
		</>
	);
}

export function ChallengeResultView({
	ref,
	onReady,
	...rest
}: Tried & OpenStart & { ref: Ref<HTMLElement>; onReady: () => void }) {
	const titleId = useId();
	const { account, limits } = rest;
	const { data, isError, refetch } = useChallenge(account.id, limits);
	const isReady = data !== undefined || isError;
	useEffect(() => {
		if (isReady) onReady();
	}, [isReady, onReady]);
	return (
		<section
			ref={ref}
			tabIndex={-1}
			aria-labelledby={titleId}
			className="scroll-mt-20 space-y-5 rounded-lg bg-card p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
		>
			<h3 id={titleId} className="text-lg font-medium">
				On your trading days
			</h3>
			{data && <Answer result={data} {...rest} />}
			{!data && !isError && (
				<div className="space-y-2">
					<output className="sr-only">Trying the limits</output>
					<Skeleton className="h-7 w-72 max-w-full" />
					<Skeleton className="h-5 w-full" />
				</div>
			)}
			{!data && isError && (
				<p role="alert" className="text-sm">
					The limits could not be tried.{" "}
					<Button variant="outline" size="sm" onClick={() => refetch()}>
						Try again
					</Button>
				</p>
			)}
		</section>
	);
}

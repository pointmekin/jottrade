import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/use-accounts";
import { useChallengeStart } from "@/hooks/use-challenge";
import { useMoney } from "@/hooks/use-money";
import { type ChallengeForm, toChallengeRules } from "@/lib/challenge-form";
import type { ChallengeStart } from "@/lib/challenge-test";
import { dayLabel, endText } from "@/lib/challenge-text";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { TRADE_SIDE_LABEL } from "@/lib/trade";
import type { ChallengeStartDetail as Detail } from "@/server/challengeActions";
import type { AccountRecord } from "@/server/portfolioActions";

/** The end of a start is at the bottom, so a long one shows its last days. */
const LAST_DAYS = 10;

type Day = Detail["days"][number];

/** A trade page shows a trade of the active account, or of "All accounts". */
function useOpenAccount(account: AccountRecord) {
	const { activeAccount, group, setActiveAccount } = useAccounts();
	const isShown =
		activeAccount?.id === account.id ||
		group?.accounts.some(({ id }) => id === account.id);
	return () => {
		if (!isShown) setActiveAccount(account.id);
	};
}

function ExitRow({
	exit,
	account,
}: {
	exit: Day["exits"][number];
	account: AccountRecord;
}) {
	const { formatMoney } = useMoney();
	const openAccount = useOpenAccount(account);
	return (
		<li>
			<Link
				to="/trades/$tradeId"
				params={{ tradeId: String(exit.tradeId) }}
				onClick={openAccount}
				className="flex min-h-[30px] items-center justify-between gap-3 rounded-md px-1 text-sm hover:bg-hover focus-visible:-outline-offset-2 pointer-coarse:min-h-10"
			>
				<span>
					{exit.symbol}{" "}
					<span className="text-muted-foreground">
						{TRADE_SIDE_LABEL[exit.side]}
					</span>
				</span>
				{exit.amount === null ? (
					<span className="text-muted-foreground">No result</span>
				) : (
					<span className={METRIC_TONE_CLASS[toneOf(exit.amount)]}>
						{formatMoney(exit.amount, account.currency ?? undefined, {
							signed: true,
						})}
					</span>
				)}
			</Link>
		</li>
	);
}

function DayBlock({ day, account }: { day: Day; account: AccountRecord }) {
	const { formatMoney } = useMoney();
	const money = (value: number, signed = false) =>
		formatMoney(value, account.currency ?? undefined, { signed });
	return (
		<li className="space-y-0.5">
			<div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1 text-sm">
				<h5 className="font-medium">{dayLabel(day.day)}</h5>
				<span>{money(day.dayResult, true)}</span>
				<p className="basis-full text-xs text-muted-foreground">
					Balance {money(day.balance)}. Lowest allowed {money(day.lowest)}.
				</p>
			</div>
			<ul>
				{day.exits.map((exit) => (
					<ExitRow
						key={`${exit.tradeId} ${new Date(exit.at).getTime()} ${exit.amount}`}
						exit={exit}
						account={account}
					/>
				))}
			</ul>
		</li>
	);
}

function Days({ days, account }: { days: Day[]; account: AccountRecord }) {
	const [isWhole, setIsWhole] = useState(false);
	const hidden = isWhole ? 0 : Math.max(0, days.length - LAST_DAYS);
	return (
		<>
			{hidden > 0 && (
				<Button variant="outline" onClick={() => setIsWhole(true)}>
					{hidden === 1
						? "Show the first day"
						: `Show the first ${hidden} days`}
				</Button>
			)}
			<ol className="space-y-3">
				{days.slice(hidden).map((day) => (
					<DayBlock key={day.day} day={day} account={account} />
				))}
			</ol>
		</>
	);
}

/** One start, day by day, with the trades that count in it. */
export function ChallengeStartDetail({
	start,
	account,
	limits,
}: {
	start: ChallengeStart;
	account: AccountRecord;
	limits: ChallengeForm;
}) {
	const { formatMoney } = useMoney();
	const { data, isPending, isError, refetch } = useChallengeStart(
		account.id,
		limits,
		start.day,
	);
	const last = data?.days.at(-1);
	return (
		<div className="space-y-3 pt-1 pb-4 pl-6">
			{isPending && <Skeleton className="h-24 w-full" />}
			{isError && (
				<p role="alert" className="text-sm">
					This start did not load.{" "}
					<Button variant="outline" size="sm" onClick={() => refetch()}>
						Try again
					</Button>
				</p>
			)}
			{data && last && (
				<>
					<p className="text-sm">
						{endText(data, last, toChallengeRules(limits), (value) =>
							formatMoney(value, account.currency ?? undefined),
						)}
					</p>
					<Days days={data.days} account={account} />
				</>
			)}
		</div>
	);
}

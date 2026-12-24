import { Link } from "@tanstack/react-router";
import { HoverDetail } from "@/components/hover-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrency } from "@/hooks/use-currency";
import { useNow } from "@/hooks/use-now";
import { useHomeToday } from "@/hooks/use-today";
import { BROKER_SYNC_STALE_MS } from "@/lib/broker-connection";
import { formatMoney, roundCents } from "@/lib/currency";
import type { HomeToday } from "@/lib/home-today";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { describePriceAge } from "@/lib/open-position";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import {
	hasLossRoom,
	leftOutText,
	todayDetail,
	todayText,
} from "@/lib/today-text";
import { cn } from "@/lib/utils";
import { HomeQuery } from "./home-query";

const LINK_CLASS =
	"text-foreground underline underline-offset-4 pointer-coarse:inline-flex pointer-coarse:min-h-9 pointer-coarse:items-center";

function TodayDetail({ today, now }: { today: HomeToday; now: number }) {
	const currency = useCurrency();
	return todayDetail(today, currency, now).map((line) => (
		<p key={line}>{line}</p>
	));
}

function RoomLine({ today, now }: { today: HomeToday; now: number }) {
	const currency = useCurrency();
	const { warnings, room, needsRules, missing } = todayText(
		today,
		currency,
		now,
	);
	return (
		<p className="text-base text-muted-foreground">
			{warnings.map((warning) => (
				<span key={warning} className="text-warning">
					{warning}{" "}
				</span>
			))}
			{room}{" "}
			{missing && (
				<>
					{missing}{" "}
					<Link to="/settings/accounts" className={cn(LINK_CLASS, "mr-2")}>
						Edit account
					</Link>{" "}
				</>
			)}
			{needsRules && (
				<>
					No daily loss limit yet.{" "}
					<Link to="/settings/rules" className={LINK_CLASS}>
						Set rules
					</Link>
				</>
			)}
		</p>
	);
}

function Today({ today }: { today: HomeToday }) {
	const currency = useCurrency();
	const now = useNow();
	const { closed, open, rules, overall } = today;
	const total = roundCents(closed.result + open.result);
	const leftOut = leftOutText(today);
	const isStale =
		open.readAt !== null &&
		now - Date.parse(open.readAt) > 2 * BROKER_SYNC_STALE_MS;
	return (
		<>
			<HoverDetail detail={<TodayDetail today={today} now={now} />}>
				<span className="block text-sm text-muted-foreground">Today</span>
				<span
					className={cn(
						"block text-[2rem] font-medium leading-10 tracking-[-0.02em]",
						METRIC_TONE_CLASS[toneOf(total)],
					)}
				>
					{formatMoney(total, currency, { signed: total !== 0 })}
				</span>
			</HoverDetail>
			<RoomLine today={today} now={now} />
			{(leftOut || isStale) && (
				<p className="text-sm text-muted-foreground">
					{leftOut}
					{isStale &&
						open.readAt &&
						` The open prices are ${describePriceAge(open.readAt, now)}.`}
				</p>
			)}
			{(rules || overall) && (
				<p role="note" className="mt-1 max-w-prose text-xs text-faint">
					{hasLossRoom(today) && "What is left counts closed trades only. "}
					{RULES_DISCLAIMER}
				</p>
			)}
		</>
	);
}

/** "Can I still trade?" Always live: the period and the filters do not change it. */
export function TodayRow() {
	const query = useHomeToday();
	return (
		<section aria-label="Today" className="min-w-0">
			<HomeQuery
				query={query}
				name="result of today"
				loading={
					<>
						<Skeleton className="h-10 w-44" />
						<Skeleton className="h-5 w-72 max-w-full" />
					</>
				}
			>
				{(today) => <Today today={today} />}
			</HomeQuery>
		</section>
	);
}

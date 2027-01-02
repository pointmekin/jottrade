import { Link } from "@tanstack/react-router";
import { HoverDetail } from "@/components/hover-detail";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrency } from "@/hooks/use-currency";
import { useMoney } from "@/hooks/use-money";
import { useNow } from "@/hooks/use-now";
import { useHomeToday } from "@/hooks/use-today";
import { BROKER_SYNC_STALE_MS } from "@/lib/broker-connection";
import { todayResult } from "@/lib/group-today";
import type { HomeToday } from "@/lib/home-today";
import { METRIC_TONE_CLASS, toneOf } from "@/lib/metric";
import { describePriceAge } from "@/lib/open-position";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import {
	hasLossRoom,
	hasNoResult,
	leftOutText,
	todayDetail,
	todayText,
} from "@/lib/today-text";
import { cn } from "@/lib/utils";
import { HomeQuery } from "./home-query";
import { LimitMeter } from "./limit-meter";

/** The size of the one large figure of Home. */
export const LEAD_FIGURE = "text-[2rem] leading-10 tracking-[-0.02em]";

const LINK_CLASS =
	"text-foreground underline underline-offset-4 pointer-coarse:inline-flex pointer-coarse:min-h-9 pointer-coarse:items-center";

function TodayDetail({ today, now }: { today: HomeToday; now: number }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	return todayDetail(today, currency, now, formatMoney).map((line) => (
		<p key={line}>{line}</p>
	));
}

function Limits({ today, now }: { today: HomeToday; now: number }) {
	const currency = useCurrency();
	const { formatMoney } = useMoney();
	const { warnings, limits, unknown, reason, needsRules, missing } = todayText(
		today,
		currency,
		now,
		formatMoney,
	);
	return (
		<div className="mt-3 space-y-3 text-sm text-muted-foreground">
			{warnings.length > 0 && (
				<p className="text-base text-warning">{warnings.join(" ")}</p>
			)}
			{limits.map((limit) => (
				<LimitMeter key={limit.name} {...limit} />
			))}
			{(unknown || reason) && (
				<p>{[unknown, reason].filter(Boolean).join(" ")}</p>
			)}
			{missing && (
				<p>
					{missing}{" "}
					<Link to="/settings/accounts" className={LINK_CLASS}>
						Edit account
					</Link>
				</p>
			)}
			{needsRules && (
				<Link to="/settings/rules" className={LINK_CLASS}>
					Set a daily loss limit
				</Link>
			)}
		</div>
	);
}

export function TodayFigure({
	today,
	currency,
	isLead,
}: {
	today: Pick<HomeToday, "closed" | "open">;
	currency: string;
	/** The one large figure of the page. */
	isLead: boolean;
}) {
	const { formatMoney } = useMoney();
	const total = todayResult(today);
	return (
		<>
			<span className="block text-sm text-muted-foreground">Today</span>
			{hasNoResult(today) ? (
				<span className="block text-base font-medium">No closed trades</span>
			) : (
				<span
					className={cn(
						"block font-medium",
						isLead ? LEAD_FIGURE : "text-xl",
						METRIC_TONE_CLASS[toneOf(total)],
					)}
				>
					{formatMoney(total, currency, { signed: total !== 0 })}
				</span>
			)}
		</>
	);
}

/** What the figure leaves out, and the age of the prices when they are old. */
export function TodayNote({
	leftOut,
	readAt,
	now,
}: {
	leftOut: string | null;
	readAt: string | null;
	now: number;
}) {
	const isStale =
		readAt !== null && now - Date.parse(readAt) > 2 * BROKER_SYNC_STALE_MS;
	if (!leftOut && !isStale) return null;
	return (
		<p className="text-sm text-muted-foreground">
			{leftOut}
			{isStale && ` The open prices are ${describePriceAge(readAt, now)}.`}
		</p>
	);
}

export const TodaySkeleton = () => (
	<>
		<Skeleton className="h-10 w-44" />
		<Skeleton className="h-5 w-72 max-w-full" />
	</>
);

function Today({ today, isLead }: { today: HomeToday; isLead: boolean }) {
	const currency = useCurrency();
	const now = useNow();
	const { open, rules, overall } = today;
	return (
		<>
			<HoverDetail
				detail={
					<>
						<TodayDetail today={today} now={now} />
						{(rules || overall) && (
							<p>
								{hasLossRoom(today) &&
									"What is left counts closed trades only. "}
								{RULES_DISCLAIMER}
							</p>
						)}
					</>
				}
			>
				<TodayFigure today={today} currency={currency} isLead={isLead} />
			</HoverDetail>
			<TodayNote
				leftOut={hasNoResult(today) ? null : leftOutText(today)}
				readAt={open.readAt}
				now={now}
			/>
			<Limits today={today} now={now} />
		</>
	);
}

/** "Can I still trade?" Always live: the period and the filters do not change it. */
export function TodayRow({ isLead = false }: { isLead?: boolean }) {
	const query = useHomeToday();
	return (
		<section aria-label="Today" className="min-w-0">
			<HomeQuery
				query={query}
				name="result of today"
				loading={<TodaySkeleton />}
			>
				{(today) => <Today today={today} isLead={isLead} />}
			</HomeQuery>
		</section>
	);
}

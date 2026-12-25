import { HoverDetail } from "@/components/hover-detail";
import { useNow } from "@/hooks/use-now";
import { useGroupTodays } from "@/hooks/use-today";
import type { AccountGroup } from "@/lib/account-group";
import { formatMoney } from "@/lib/currency";
import {
	type AccountToday,
	addTodays,
	limitLines,
	todayResult,
} from "@/lib/group-today";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import { leftOutText } from "@/lib/today-text";
import { HomeQuery } from "./home-query";
import { TodayFigure, TodayNote, TodaySkeleton } from "./today-row";

function Today({
	accounts,
	currency,
}: {
	accounts: AccountToday[];
	currency: string;
}) {
	const now = useNow();
	const total = addTodays(accounts);
	const limits = limitLines(accounts, currency, now);
	return (
		<>
			<HoverDetail
				detail={
					<>
						{accounts.map(({ name, today }) => (
							<p
								key={today.dayKey + name}
								className="flex justify-between gap-3"
							>
								<span className="min-w-0 break-words">{name}</span>
								<span className="shrink-0">
									{formatMoney(todayResult(today), currency, { signed: true })}
								</span>
							</p>
						))}
						<p>Each account counts its own trading day.</p>
					</>
				}
			>
				<TodayFigure total={todayResult(total)} currency={currency} />
			</HoverDetail>
			{limits.map((line) => (
				<p key={line} className="text-base break-words text-warning">
					{line}
				</p>
			))}
			<TodayNote
				leftOut={leftOutText(total)}
				readAt={total.open.readAt}
				now={now}
			/>
			{limits.length > 0 && (
				<p role="note" className="mt-1 max-w-prose text-xs text-faint">
					{RULES_DISCLAIMER}
				</p>
			)}
		</>
	);
}

/** Today of all counted accounts. A daily limit belongs to one account, so there is none here. */
export function GroupTodayRow({ group }: { group: AccountGroup }) {
	const query = useGroupTodays(group);
	const names = new Map(group.accounts.map(({ id, name }) => [id, name]));
	return (
		<section aria-label="Today" className="min-w-0">
			<HomeQuery
				query={query}
				name="result of today"
				loading={<TodaySkeleton />}
			>
				{(todays) => (
					<Today
						accounts={todays.map(({ portfolioId, today }) => ({
							name: names.get(portfolioId) ?? "",
							today,
						}))}
						currency={group.currency}
					/>
				)}
			</HomeQuery>
		</section>
	);
}

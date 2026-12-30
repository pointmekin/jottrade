import { HoverDetail } from "@/components/hover-detail";
import { useMoney } from "@/hooks/use-money";
import { useNow } from "@/hooks/use-now";
import { useGroupTodays } from "@/hooks/use-today";
import type { AccountGroup } from "@/lib/account-group";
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
	const { formatMoney } = useMoney();
	const now = useNow();
	const total = addTodays(accounts);
	const limits = limitLines(accounts, currency, now, formatMoney);
	return (
		<>
			<HoverDetail
				detail={
					<>
						{accounts.map(({ id, name, today }) => (
							<p key={id} className="flex justify-between gap-3">
								<span className="min-w-0 break-words">{name}</span>
								<span className="shrink-0">
									{formatMoney(todayResult(today), currency, { signed: true })}
								</span>
							</p>
						))}
						<p>Each account counts its own trading day.</p>
						{limits.length > 0 && <p>{RULES_DISCLAIMER}</p>}
					</>
				}
			>
				<TodayFigure total={todayResult(total)} currency={currency} />
			</HoverDetail>
			{limits.map(({ id, text }) => (
				<p key={id} className="text-base break-words text-warning">
					{text}
				</p>
			))}
			<TodayNote
				leftOut={leftOutText(total)}
				readAt={total.open.readAt}
				now={now}
			/>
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
							id: portfolioId,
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

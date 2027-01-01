import { Link } from "@tanstack/react-router";
import { InsightSection } from "@/components/insights/insight-section";
import { NoR } from "@/components/insights/no-r";
import { useScopeSearch } from "@/hooks/use-scope-search";
import { WEEKDAY_NAMES } from "@/lib/date";
import type { HeatCell } from "@/lib/insight-groups";
import { averageRText, FEW_TRADES, isFew, rCoverage } from "@/lib/insight-text";
import { FINDING_MIN_TRADES } from "@/lib/insights";
import { UNAVAILABLE } from "@/lib/metric";
import { plural } from "@/lib/risk-rule-format";
import { TradeStatus } from "@/lib/trade";
import {
	OTHER_SESSION,
	type SessionWindow,
	sessionGroups,
} from "@/lib/trading-session";
import { cn } from "@/lib/utils";

const WORKDAYS = [1, 2, 3, 4, 5];
const WEEKEND = [6, 0];
/** An average of 1R has the full tint. */
const FULL_TINT_R = 1;

function tint({ avgR, count }: HeatCell) {
	if (avgR === null || Number(avgR.toFixed(1)) === 0) return undefined;
	const share = 0.35 + 0.65 * Math.min(1, Math.abs(avgR) / FULL_TINT_R);
	const strength = Math.round(share * (isFew(count) ? 12 : 28));
	const color = avgR > 0 ? "var(--success)" : "var(--destructive)";
	return `color-mix(in srgb, ${color} ${strength}%, transparent)`;
}

function Cell({ cell, name }: { cell: HeatCell; name: string }) {
	const scope = useScopeSearch();
	const text = averageRText(cell.avgR, 1);
	const few = isFew(cell.count) ? `. ${FEW_TRADES}` : "";
	return (
		<Link
			to="/trades"
			search={{
				...scope,
				status: TradeStatus.Closed,
				session: cell.session,
				weekday: cell.weekday,
			}}
			aria-label={`Open ${cell.count} ${name} trades, average ${cell.avgR === null ? "R not known" : text}`}
			title={`${plural(cell.count, "trade")}${few}`}
			className={cn(
				"flex h-[35px] items-center justify-center rounded-sm bg-secondary text-xs hover:outline hover:outline-edge pointer-coarse:h-10",
				isFew(cell.count) && "text-muted-foreground",
			)}
			style={{ backgroundColor: tint(cell) }}
		>
			{text}
		</Link>
	);
}

/** Average R by the session of the entry and the weekday of the close. */
export function SessionHeatmap({
	cells,
	sessions,
	withR,
	closedTrades,
}: {
	cells: HeatCell[];
	sessions: SessionWindow[];
	withR: number;
	closedTrades: number;
}) {
	const has = (match: (cell: HeatCell) => boolean) => cells.some(match);
	const days = [
		...WORKDAYS,
		...WEEKEND.filter((day) => has((cell) => cell.weekday === day)),
	];
	const rows = sessionGroups(sessions).filter(
		({ key }) =>
			key !== OTHER_SESSION.key || has((cell) => cell.session === key),
	);
	const cellAt = (session: string, weekday: number) =>
		cells.find((cell) => cell.session === session && cell.weekday === weekday);

	return (
		<InsightSection
			title="By session and weekday"
			detail={rCoverage("Average R per trade", withR, closedTrades)}
			actions={
				<Link
					to="/settings/sessions"
					className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
				>
					Change sessions
				</Link>
			}
		>
			{withR === 0 ? (
				<NoR />
			) : (
				<table className="w-full table-fixed border-separate border-spacing-0.5 text-sm">
					<caption className="sr-only">
						Average R per trade by session and weekday
					</caption>
					<thead>
						<tr>
							<th scope="col" className="w-14 md:w-20">
								<span className="sr-only">Session</span>
							</th>
							{days.map((day) => (
								<th
									key={day}
									scope="col"
									className="pb-1 text-xs font-normal text-faint"
								>
									<abbr title={WEEKDAY_NAMES[day]} className="no-underline">
										{WEEKDAY_NAMES[day].slice(0, 3)}
									</abbr>
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{rows.map(({ key, name }) => (
							<tr key={key}>
								<th
									scope="row"
									className="text-left text-xs font-normal wrap-anywhere text-muted-foreground"
								>
									{name}
								</th>
								{days.map((day) => {
									const cell = cellAt(key, day);
									return (
										<td key={day} className="p-0">
											{cell ? (
												<Cell
													cell={cell}
													name={`${WEEKDAY_NAMES[day]} ${name}`}
												/>
											) : (
												<span className="flex h-[35px] items-center justify-center rounded-sm bg-hover text-xs text-faint pointer-coarse:h-10">
													<span aria-hidden>{UNAVAILABLE}</span>
													<span className="sr-only">No trades</span>
												</span>
											)}
										</td>
									);
								})}
							</tr>
						))}
					</tbody>
				</table>
			)}
			{withR > 0 && cells.some((cell) => isFew(cell.count)) && (
				<p className="text-xs text-muted-foreground">
					{`${FEW_TRADES}: a faded cell has fewer than ${FINDING_MIN_TRADES}.`}
				</p>
			)}
		</InsightSection>
	);
}

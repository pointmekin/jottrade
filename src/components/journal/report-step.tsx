import { useAccounts } from "@/hooks/use-accounts";
import type { FileDraft } from "@/lib/csv-draft";
import { ZONES } from "@/lib/csv-zones";
import type { Mt5Report } from "@/lib/mt5-report";
import { plural } from "@/lib/risk-rule-format";
import { CsvChoice } from "./csv-choice";
import { type KnownFileProps, KnownFileStep } from "./known-file-step";

function ReportFacts({
	draft,
	report,
}: {
	draft: FileDraft;
	report: Mt5Report;
}) {
	const { accounts } = useAccounts();
	const account = accounts.find(({ id }) => id === draft.portfolioId)?.name;
	const { closedCount, openCount, otherDeals, server } = report;
	const from = server ? ` from ${server}` : "";
	return (
		<>
			<p>
				{`${draft.fileName} is a MetaTrader 5 report${from}. It has ${plural(closedCount, "closed position")} and ${plural(openCount, "open position")}, and they go to ${account}.`}
			</p>
			{report.hasUnknownTable && (
				<p className="text-warning">
					JotTrade does not know the table of the open positions in this report,
					so it leaves them out.
				</p>
			)}
			{otherDeals > 0 && (
				<p className="text-muted-foreground">
					{`${plural(otherDeals, "entry is not a trade", "entries are not trades")}, for example a deposit. JotTrade does not import ${otherDeals === 1 ? "it" : "them"}.`}
				</p>
			)}
		</>
	);
}

/** JotTrade knows the columns of the report, but a report does not say its time zone. */
export function ReportStep({
	report,
	...props
}: KnownFileProps & { report: Mt5Report }) {
	const { draft, onChange } = props;
	const { symbol, openedAt } = report.first;
	return (
		<KnownFileStep
			{...props}
			title="MetaTrader 5 report"
			facts={() => <ReportFacts draft={draft} report={report} />}
			questions={() => (
				<>
					<CsvChoice
						label="Time zone of the broker's server"
						options={ZONES}
						value={draft.format.timeZone}
						isMissing={!draft.format.timeZone}
						onChange={(timeZone) =>
							onChange({ ...draft, format: { ...draft.format, timeZone } })
						}
					/>
					<div className="space-y-1 text-xs text-muted-foreground">
						<p>
							{`The report has the clock of the server, which can differ from yours: ${symbol} opened at ${openedAt}. To find the time zone, compare the time in Market Watch with your own clock, or ask your broker.`}
						</p>
						{draft.savedName && (
							<p>This is your answer from the last report of this server.</p>
						)}
					</div>
				</>
			)}
		/>
	);
}

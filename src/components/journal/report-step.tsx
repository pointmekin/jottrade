import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { useSavedSymbols } from "@/hooks/use-saved-symbols";
import { type FileDraft, formatToSave, viewOf } from "@/lib/csv-draft";
import type { CsvFormat } from "@/lib/csv-format";
import { ZONES } from "@/lib/csv-zones";
import type { Mt5Report } from "@/lib/mt5-report";
import { plural } from "@/lib/risk-rule-format";
import { CsvChoice } from "./csv-choice";
import { CsvFirstRows } from "./csv-first-rows";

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
		<div className="space-y-1 text-sm">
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
		</div>
	);
}

/** JotTrade knows the columns of the report, but a report does not say its time zone. */
export function ReportStep({
	draft,
	report,
	pending,
	onChange,
	onBack,
	onCheck,
}: {
	draft: FileDraft;
	report: Mt5Report;
	pending: boolean;
	onChange: (draft: FileDraft) => void;
	onBack: () => void;
	onCheck: (format: CsvFormat) => void;
}) {
	const { data: savedSymbols = [] } = useSavedSymbols();
	const view = viewOf(draft, savedSymbols);
	const isReady = !view.conflict && !view.missing.length;
	const { symbol, openedAt } = report.first;
	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (isReady) onCheck(formatToSave(draft, view));
	};
	return (
		<form
			aria-label="MetaTrader 5 report"
			className="space-y-4"
			onSubmit={submit}
		>
			<ReportFacts draft={draft} report={report} />
			<div className="space-y-3 rounded-lg bg-side p-4">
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
			</div>
			{view.conflict && (
				<p
					role="alert"
					className="rounded-lg bg-warning-wash p-3 text-sm text-warning"
				>
					{view.conflict}
				</p>
			)}
			{view.firstRows.length > 0 && (
				<CsvFirstRows
					rows={view.firstRows}
					portfolioId={draft.portfolioId}
					currency={draft.currency}
				/>
			)}
			<div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
				<output className="mr-auto text-sm">
					{view.missing.length > 0 &&
						`Still needed: ${view.missing.join(", ")}.`}
				</output>
				<Button type="button" variant="outline" onClick={onBack}>
					Choose another file
				</Button>
				<Button type="submit" disabled={pending || !isReady}>
					{pending ? "Checking…" : "Check the trades"}
				</Button>
			</div>
		</form>
	);
}

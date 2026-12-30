import { format, parseISO } from "date-fns";
import { Check, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAccounts } from "@/hooks/use-accounts";
import { useMoney } from "@/hooks/use-money";
import {
	ACCOUNT_ENTRY_LABEL,
	type AccountEntryKind,
} from "@/lib/account-entry";
import type { ExnessStatement } from "@/lib/exness-statement";
import {
	type ImportDecision,
	ImportKind,
	type ImportPreviewRow,
	type ImportReceipt,
} from "@/lib/import-batch";
import { recordNet } from "@/lib/import-record";
import { plural } from "@/lib/risk-rule-format";
import { previewStatement } from "@/lib/statement-preview";

export type StagedStatement = {
	statement: ExnessStatement;
	batch: ImportReceipt;
	balanceBefore: number;
};

const formatDay = (day: string) => format(parseISO(day), "d MMM yyyy");

const Choice = { Skip: "skip", Add: "add" } as const;
type Choice = (typeof Choice)[keyof typeof Choice];

const CHOICE_LABELS: Record<Choice, string> = { skip: "Skip", add: "Add" };

function describeRecord({ record }: ImportPreviewRow) {
	if (record?.kind === ImportKind.Trades)
		return `${record.symbol}, ${record.quantity}, closed ${formatDay((record.exitDate ?? record.entryDate).slice(0, 10))}`;
	if (record?.kind === ImportKind.Adjustments)
		return `${ACCOUNT_ENTRY_LABEL[record.entryKind as AccountEntryKind]}, ${formatDay(record.occurredAt.slice(0, 10))}`;
	return "";
}

function RecordChoices({
	rows,
	added,
	currency,
	onChange,
}: {
	rows: ImportPreviewRow[];
	added: ReadonlySet<number>;
	currency: string;
	onChange: (rowNumber: number, isAdded: boolean) => void;
}) {
	const { formatMoney } = useMoney();
	return (
		<section aria-label="Records to decide" className="space-y-2">
			<h3 className="text-sm font-medium">
				{plural(rows.length, "record needs", "records need")} your decision
			</h3>
			<ul className="max-h-56 divide-y divide-edge overflow-y-auto">
				{rows.map((row) => (
					<li
						key={row.rowNumber}
						className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2 text-sm"
					>
						<div className="min-w-0">
							<p>
								{describeRecord(row)}{" "}
								<span className="tabular-nums">
									{formatMoney(Number(recordNet(row.record)), currency, {
										signed: true,
									})}
								</span>
							</p>
							<p className="text-xs text-muted-foreground">{row.reason}</p>
						</div>
						<SegmentedControl
							label={`Decision for ${describeRecord(row)}`}
							options={CHOICE_LABELS}
							value={added.has(row.rowNumber) ? Choice.Add : Choice.Skip}
							onChange={(choice) =>
								onChange(row.rowNumber, choice === Choice.Add)
							}
						/>
					</li>
				))}
			</ul>
		</section>
	);
}

function BalanceCheck({
	statement,
	balanceAfter,
	difference,
	moneyBefore,
}: {
	statement: ExnessStatement;
	balanceAfter: number;
	difference: number;
	moneyBefore: number;
}) {
	const { formatMoney } = useMoney();
	const money = (value: number) => formatMoney(value, statement.currency);
	const isMatch = difference === 0;
	return (
		<section aria-label="Balance" className="rounded-lg bg-field p-4 text-sm">
			<dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 tabular-nums">
				<dt>Balance in JotTrade after the import</dt>
				<dd className="text-right font-medium">{money(balanceAfter)}</dd>
				<dt>Balance in the statement</dt>
				<dd className="text-right font-medium">
					{money(Number(statement.balance))}
				</dd>
			</dl>
			<p className="mt-3 flex gap-2">
				{isMatch ? (
					<Check aria-hidden className="mt-0.5 size-4 shrink-0" />
				) : (
					<TriangleAlert
						aria-hidden
						className="mt-0.5 size-4 shrink-0 text-warning"
					/>
				)}
				<span>
					{isMatch && "The balances match."}
					{!isMatch &&
						`JotTrade has ${money(Math.abs(difference))} ${difference > 0 ? "more" : "less"} than the statement.`}
					{!isMatch &&
						moneyBefore !== 0 &&
						` The records of the statement do not explain ${money(moneyBefore)} of its balance. Usually it starts after the first deposit: it starts on ${formatDay(statement.from)}. Download it again with an earlier start date.`}
					{!isMatch &&
						moneyBefore === 0 &&
						" Your journal has records that the statement does not have, or you skipped some."}
				</span>
			</p>
		</section>
	);
}

export function StatementPreview({
	staged,
	isSaving,
	onCancel,
	onConfirm,
	onDone,
}: {
	staged: StagedStatement;
	isSaving: boolean;
	onCancel: () => void;
	onConfirm: (decisions: ImportDecision[]) => void;
	onDone: () => void;
}) {
	const { statement, batch, balanceBefore } = staged;
	const { accounts } = useAccounts();
	const [added, setAdded] = useState<ReadonlySet<number>>(new Set());
	const preview = previewStatement(batch, statement, balanceBefore, added);
	const accountName = accounts.find(({ id }) => id === batch.portfolioId)?.name;
	const handleChoice = (rowNumber: number, isAdded: boolean) => {
		const next = new Set(added);
		if (isAdded) next.add(rowNumber);
		else next.delete(rowNumber);
		setAdded(next);
	};
	const notImported = [
		statement.openTrades > 0 && plural(statement.openTrades, "open trade"),
		statement.cancelledOrders > 0 &&
			plural(statement.cancelledOrders, "cancelled order"),
	].filter(Boolean);
	return (
		<div className="space-y-4">
			<p className="text-sm text-muted-foreground">
				Exness account {statement.accountNumber}, {formatDay(statement.from)} to{" "}
				{formatDay(statement.to)}. The records go to{" "}
				<span className="text-foreground">{accountName}</span>.
			</p>
			<table className="w-full text-sm tabular-nums">
				<thead className="text-xs text-muted-foreground">
					<tr>
						<th className="py-1.5 text-left font-normal">In the statement</th>
						<th className="py-1.5 text-right font-normal">New</th>
						<th className="py-1.5 pl-4 text-right font-normal">
							Already recorded
						</th>
					</tr>
				</thead>
				<tbody className="divide-y divide-edge border-t border-edge">
					{preview.groups.map(({ label, fresh, recorded }) => (
						<tr key={label}>
							<th className="py-2 text-left font-normal">{label}</th>
							<td className="py-2 text-right font-medium">{fresh}</td>
							<td className="py-2 pl-4 text-right text-muted-foreground">
								{recorded}
							</td>
						</tr>
					))}
				</tbody>
			</table>
			{preview.corrections > 0 && (
				<p className="text-sm">
					{plural(
						preview.corrections,
						"recorded trade gets",
						"recorded trades get",
					)}{" "}
					the figures of the statement.
				</p>
			)}
			{preview.choices.length > 0 && (
				<RecordChoices
					rows={preview.choices}
					added={added}
					currency={statement.currency}
					onChange={handleChoice}
				/>
			)}
			<BalanceCheck
				statement={statement}
				balanceAfter={preview.balanceAfter}
				difference={preview.difference}
				moneyBefore={preview.moneyBefore}
			/>
			{notImported.length > 0 && (
				<p className="text-xs text-muted-foreground">
					Not imported: {notImported.join(" and ")}.
					{statement.openTrades > 0 &&
						" Import a new statement after you close an open trade."}
				</p>
			)}
			<div className="flex flex-wrap justify-end gap-2">
				<Button variant="ghost" disabled={isSaving} onClick={onCancel}>
					Choose another file
				</Button>
				{preview.changes > 0 && (
					<Button
						disabled={isSaving}
						onClick={() => onConfirm(preview.decisions)}
					>
						{isSaving
							? "Saving…"
							: `Import ${plural(preview.changes, "record")}`}
					</Button>
				)}
				{preview.changes === 0 && (
					<Button onClick={onDone}>Nothing new, close</Button>
				)}
			</div>
		</div>
	);
}

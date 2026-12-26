import { AccountEntryKind } from "./account-entry";
import { roundCents } from "./currency";
import { type ExnessStatement, moneyBeforeStatement } from "./exness-statement";
import {
	ImportAction,
	type ImportDecision,
	ImportKind,
	type ImportPreviewRow,
	type ImportReceipt,
} from "./import-batch";
import { buildImportPlan } from "./import-plan";
import { summarizeImport } from "./import-reconciliation";

export type StatementGroup = {
	label: string;
	fresh: number;
	recorded: number;
};

const FRESH = new Set<ImportAction>([
	ImportAction.Insert,
	ImportAction.Reimport,
]);

const isFunding = ({ record }: ImportPreviewRow) =>
	record?.kind === ImportKind.Adjustments &&
	record.entryKind !== AccountEntryKind.Adjustment;

/** The matcher cannot decide on these records, or the trader removed them before. */
export const needsChoice = ({ action }: ImportPreviewRow) =>
	action === ImportAction.Ambiguous || action === ImportAction.Exclude;

const choiceOf = (row: ImportPreviewRow, isAdded: boolean): ImportDecision => {
	const add = row.reason.includes("removed")
		? ImportAction.Reimport
		: ImportAction.Insert;
	return {
		rowNumber: row.rowNumber,
		action: isAdded ? add : ImportAction.Exclude,
	};
};

/** What the import does with the choices of the trader, and the balance that it leaves. */
export function previewStatement(
	batch: Pick<ImportReceipt, "rows">,
	statement: ExnessStatement,
	balanceBefore: number,
	added: ReadonlySet<number>,
) {
	const { rows } = batch;
	const choices = rows.filter(needsChoice);
	const decisions = choices.map((row) =>
		choiceOf(row, added.has(row.rowNumber)),
	);
	const plan = buildImportPlan(rows, decisions);
	const summary = summarizeImport(rows, plan);
	const actionOf = new Map(plan.map((item) => [item.rowNumber, item.action]));
	const groupOf = (
		label: string,
		isInGroup: (row: ImportPreviewRow) => boolean,
	): StatementGroup => {
		const members = rows.filter(isInGroup);
		const count = (isCounted: (action: ImportAction | undefined) => boolean) =>
			members.filter((row) => isCounted(actionOf.get(row.rowNumber))).length;
		return {
			label,
			fresh: count((action) => action !== undefined && FRESH.has(action)),
			recorded: count(
				(action) =>
					action === ImportAction.Duplicate ||
					action === ImportAction.Superseded ||
					action === ImportAction.Correct,
			),
		};
	};
	const balanceAfter = roundCents(balanceBefore + Number(summary.accountDelta));
	return {
		choices,
		decisions,
		groups: [
			groupOf(
				"Closed trades",
				({ record }) => record?.kind === ImportKind.Trades,
			),
			groupOf("Deposits and withdrawals", isFunding),
			groupOf(
				"Dividends and adjustments",
				(row) => row.record?.kind === ImportKind.Adjustments && !isFunding(row),
			),
		].filter(({ fresh, recorded }) => fresh + recorded > 0),
		corrections: plan.filter(({ action }) => action === ImportAction.Correct)
			.length,
		changes: summary.expectedMutations,
		balanceAfter,
		/** What the journal has more than Exness. */
		difference: roundCents(balanceAfter - Number(statement.balance)),
		moneyBefore: Number(moneyBeforeStatement(statement)),
	};
}

import {
	ImportAction,
	type ImportDecision,
	ImportKind,
	type ImportPreviewRow,
	LeftOut,
} from "./import-batch";
import { plural } from "./risk-rule-format";
import { SpecSource } from "./trade-risk-schema";

const LEFT_OUT_WORDS: Record<LeftOut, [string, string]> = {
	[LeftOut.Cancelled]: ["cancelled order", "cancelled orders"],
	[LeftOut.NotFilled]: ["order without a fill", "orders without a fill"],
	[LeftOut.OtherAccount]: ["row of another account", "rows of other accounts"],
	[LeftOut.Side]: ["row that is not a trade", "rows that are not trades"],
	[LeftOut.Total]: ["total or note at the end", "totals or notes at the end"],
	[LeftOut.Option]: ["fill of an option", "fills of options"],
	[LeftOut.Conversion]: ["currency conversion", "currency conversions"],
	[LeftOut.OtherCurrency]: [
		"fill in another currency",
		"fills in other currencies",
	],
	[LeftOut.UnknownAsset]: [
		"fill of a bond or another product",
		"fills of bonds or other products",
	],
};

/** "Left out: 2 cancelled orders, 1 total or note at the end." */
export function leftOutText(rows: Pick<ImportPreviewRow, "leftOut">[]) {
	const parts = Object.values(LeftOut).flatMap((reason) => {
		const count = rows.filter(({ leftOut }) => leftOut === reason).length;
		return count ? [plural(count, ...LEFT_OUT_WORDS[reason])] : [];
	});
	return parts.length ? `Left out: ${parts.join(", ")}.` : null;
}

/** The symbols whose result JotTrade calculated with a contract that it does not know. */
export const fallbackSymbols = (rows: ImportPreviewRow[]) => [
	...new Set(
		rows.flatMap(({ record }) =>
			record?.kind === ImportKind.Trades &&
			record.pnlCalculation?.specSource === SpecSource.LegacyFallback
				? [record.symbol]
				: [],
		),
	),
];

const needsAnswer = ({ action }: ImportPreviewRow) =>
	action === ImportAction.Error || action === ImportAction.Ambiguous;

function urgency(row: ImportPreviewRow) {
	if (needsAnswer(row)) return 0;
	if (row.hints?.length) return 1;
	return row.leftOut ? 3 : 2;
}

/** The rows that need an answer come first, and the rows that are left out come last. */
export const rowsToRead = (rows: ImportPreviewRow[]) =>
	[...rows].sort((a, b) => urgency(a) - urgency(b));

export type BulkChoice = { label: string; decisions: ImportDecision[] };

/** One answer for all the rows that ask the same thing. */
export function bulkChoices(
	rows: ImportPreviewRow[],
	decisions: Record<number, ImportDecision>,
): BulkChoice[] {
	const open = rows.filter(
		(row) => needsAnswer(row) && !decisions[row.rowNumber],
	);
	const doubtful = open.filter(
		({ action, record }) => action === ImportAction.Ambiguous && record,
	);
	const known = doubtful.flatMap(({ rowNumber, candidates }) => {
		const [candidate] = candidates;
		return candidates.length === 1 && !candidate.isInBin
			? [
					{
						rowNumber,
						action: ImportAction.Correct,
						targetId: candidate.id,
						expectedRevision: candidate.revision,
					},
				]
			: [];
	});
	const all = (label: string, list: ImportDecision[]) =>
		list.length > 1 ? [{ label, decisions: list }] : [];
	return [
		...all(`Update the ${known.length} recorded trades`, known),
		...all(
			`Add ${doubtful.length} as new trades`,
			doubtful.map(({ rowNumber, reason }) => ({
				rowNumber,
				action: reason.includes("removed")
					? ImportAction.Reimport
					: ImportAction.Insert,
			})),
		),
		...all(
			`Leave out ${open.length} rows`,
			open.map(({ rowNumber }) => ({
				rowNumber,
				action: ImportAction.Exclude,
			})),
		),
	];
}

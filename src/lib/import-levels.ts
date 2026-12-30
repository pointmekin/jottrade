import { LAST_STOP_COLUMN, LAST_TARGET_COLUMN } from "./broker-ledger";
import {
	type FileRowFacts,
	ImportAction,
	type ImportCommitPlan,
	ImportKind,
	type ImportLevels,
} from "./import-batch";
import {
	type CsvRow,
	normalizeImportHeader,
	positiveImportDecimal,
} from "./import-values";

const NOT_RECORDED = new Set<ImportAction>([
	ImportAction.Exclude,
	ImportAction.Superseded,
]);

/** The stop and the target that a file record has. Null when it has neither. */
export function levelsOf({
	source,
	levels,
}: Pick<FileRowFacts, "levels"> & { source: CsvRow }): ImportLevels | null {
	// A file with matched columns read them already.
	if (levels !== undefined) return levels;
	const price = (column: string) => {
		const field = Object.keys(source).find(
			(name) => normalizeImportHeader(name) === column,
		);
		return field ? positiveImportDecimal(source[field]) : null;
	};
	const stop = price(LAST_STOP_COLUMN);
	const target = price(LAST_TARGET_COLUMN);
	return stop || target ? { stop, target } : null;
}

/** They are not in the broker record, because its fingerprint and its undo do not have them. */
export const importedLevels = (plan: ImportCommitPlan[]) =>
	plan.flatMap((item) => {
		const { action, after, fingerprint, occurrence } = item;
		if (after?.kind !== ImportKind.Trades || NOT_RECORDED.has(action))
			return [];
		const levels = levelsOf(item);
		return levels ? [{ fingerprint, occurrence, ...levels }] : [];
	});

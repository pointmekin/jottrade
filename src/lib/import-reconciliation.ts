import {
	type BrokerRecord,
	type BrokerTrade,
	ImportAction,
	type ImportCommitPlan,
	ImportKind,
	type ImportPreviewRow,
	type ImportSummary,
} from "./import-batch";
import { isFileSource, recordAccountNet, recordNet } from "./import-record";
import { subtractImportMoney, sumImportMoney } from "./import-values";
import { TradeStatus } from "./trade";

const MUTATING_ACTIONS = new Set<ImportAction>([
	ImportAction.Insert,
	ImportAction.Reimport,
	ImportAction.Correct,
	ImportAction.Adopt,
]);
/** The import replaces the fills of a trade only when the source has them. */
const isWithFills = (record: BrokerRecord | null) =>
	record?.kind === ImportKind.Trades && record.fills !== undefined;
const replacedNet = ({ before, after }: ImportCommitPlan) =>
	before?.kind === ImportKind.Trades && !isWithFills(after)
		? recordAccountNet({ ...before, fills: undefined })
		: recordAccountNet(before);
/** A matched file gives no result to an open trade, because it is not a result yet. */
const isOpenInFile = (trade: BrokerTrade) =>
	trade.status === TradeStatus.Open && isFileSource(trade.brokerSource);

export function summarizeImport(
	rows: ImportPreviewRow[],
	plan: ImportCommitPlan[] = [],
): ImportSummary {
	const counts: ImportSummary["counts"] = {};
	for (const row of rows) counts[row.action] = (counts[row.action] ?? 0) + 1;
	const trades = rows.flatMap((row) =>
		row.record?.kind === ImportKind.Trades ? [row.record] : [],
	);
	const openTrades = trades.filter(
		(trade) => trade.status !== TradeStatus.Closed,
	);
	const deltas = plan.map((item) => {
		if (
			item.action === ImportAction.Insert ||
			item.action === ImportAction.Reimport
		)
			return recordAccountNet(item.after);
		if (item.action === ImportAction.Correct)
			return subtractImportMoney(
				recordAccountNet(item.after),
				replacedNet(item),
			);
		return "0";
	});
	return {
		warnings: [
			...(rows.length >= 1000 &&
			trades.length === rows.length &&
			!trades.some((trade) => isFileSource(trade.brokerSource))
				? [
						"The native history export may be capped at 1000 records. Check that the selected date range covers your intended source.",
					]
				: []),
			...new Set(
				rows.flatMap((row) =>
					Object.entries(row.source)
						.filter(
							([key, value]) =>
								key.trim().toLowerCase() === "export warning" && value,
						)
						.map(([, value]) => value as string),
				),
			),
		],
		rows: rows.length,
		counts,
		gross: sumImportMoney(trades.map((trade) => trade.brokerProfit ?? "0")),
		commission: sumImportMoney(
			trades.map((trade) => trade.brokerCommission ?? "0"),
		),
		swap: sumImportMoney(trades.map((trade) => trade.brokerSwap ?? "0")),
		sourceNet: sumImportMoney(rows.map((row) => recordAccountNet(row.record))),
		openRows: openTrades.length,
		openNet: sumImportMoney(openTrades.map(recordNet)),
		accountDelta: sumImportMoney(deltas),
		expectedAccountDelta: sumImportMoney(deltas),
		expectedMutations: plan.filter((item) => MUTATING_ACTIONS.has(item.action))
			.length,
		actualMutations: null,
		accountBefore: null,
		accountAfter: null,
		reconciled: null,
		unknownAmounts: rows.filter(
			(row) =>
				!row.leftOut &&
				!row.question &&
				(!row.record ||
					(row.record.kind === ImportKind.Trades &&
						row.record.netPnl === null &&
						!isOpenInFile(row.record))),
		).length,
		excluded: rows.filter(
			(row) => row.action === ImportAction.Exclude && !row.leftOut,
		).length,
	};
}

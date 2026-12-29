import { and, isNull, or, sql } from "drizzle-orm";
import { db } from "@/db";
import { trades } from "@/db/schema";
import { ownedTrade } from "@/db/trade-filter";
import {
	OPENING_STOP_COLUMN,
	OPENING_TARGET_COLUMN,
} from "@/lib/broker-ledger";
import {
	type ImportCommitPlan,
	ImportKind,
	type ImportPreviewRow,
	type ImportReceipt,
} from "@/lib/import-batch";
import type { TradeSide } from "@/lib/trade";
import {
	calculateInitialRisk,
	resolveRiskInstrument,
	validateInitialStop,
} from "@/lib/trade-risk";
import { RiskCaptureSource } from "@/lib/trade-risk-schema";
import type { ExnessClient } from "./exness-client";

/** Reads the contract of a symbol. A broker without a stop on its opening order has none. */
export type ReadContract = ExnessClient["conditions"];
type Contract = { contractSize: string | null; quoteCurrency?: string };

const stopOf = (source: ImportPreviewRow["source"]) =>
	source[OPENING_STOP_COLUMN] || undefined;

/** Reads the contract of each symbol with a stop. It runs before the import, so a failure changes nothing. */
export async function loadContracts(
	readContract: ReadContract,
	rows: ImportPreviewRow[],
): Promise<Map<string, Contract>> {
	const contracts = new Map<string, Contract>();
	for (const { source } of rows) {
		const symbol = source.symbol;
		if (!symbol || !stopOf(source) || contracts.has(symbol)) continue;
		// One at a time: Exness allows four of these requests per second.
		// react-doctor-disable-next-line react-doctor/async-await-in-loop
		const conditions = await readContract(symbol);
		contracts.set(symbol, {
			contractSize: conditions.contract_size ?? null,
			quoteCurrency: conditions.quote_currency,
		});
	}
	return contracts;
}

function openingRisk(
	item: ImportCommitPlan,
	contracts: Map<string, Contract>,
	accountCurrency: string,
) {
	const { after, source } = item;
	const initialStopPrice = stopOf(source);
	const contract = contracts.get(source.symbol ?? "");
	if (after?.kind !== ImportKind.Trades || !initialStopPrice || !contract)
		return null;
	const side = after.side as TradeSide;
	const { spec } = resolveRiskInstrument(after.symbol, contract.quoteCurrency);
	// A cent account or an index can have another contract size than JotTrade
	// assumes. An unknown risk is better than a wrong one.
	if (Number(contract.contractSize) !== spec.contractSize) return null;
	try {
		validateInitialStop(side, after.entryPrice, initialStopPrice);
	} catch {
		// A stop past the entry protects profit. It is not the original risk.
		return null;
	}
	return calculateInitialRisk({
		symbol: after.symbol,
		side,
		entryPrice: after.entryPrice,
		quantity: after.quantity,
		entryDate: after.entryDate,
		targetPrice: source[OPENING_TARGET_COLUMN] || null,
		initialStopPrice,
		accountCurrency,
		confirmedUnitQuoteCurrency: contract.quoteCurrency,
		captureSource: RiskCaptureSource.Broker,
	});
}

/** Saves the stop of the opening order as the original risk. It never replaces a plan that the user made. */
export async function saveOpeningRisk(
	receipt: Pick<ImportReceipt, "outcomes" | "sourceCurrency">,
	plan: ImportCommitPlan[],
	contracts: Map<string, Contract>,
	userId: string,
) {
	const recordIds = new Map(
		receipt.outcomes.map((item) => [item.rowNumber, item.recordId]),
	);
	const updates = plan.flatMap((item) => {
		const risk = openingRisk(item, contracts, receipt.sourceCurrency);
		const tradeId = recordIds.get(item.rowNumber);
		if (!risk || !tradeId) return [];
		// The import undo compares `editRevision`, so this write cannot raise it.
		return db
			.update(trades)
			.set({ ...risk, reviewedEditRevision: null })
			.where(
				and(
					ownedTrade(userId, tradeId),
					isNull(trades.riskCorrectionHistory),
					or(
						isNull(trades.initialRiskSnapshot),
						sql`${trades.initialRiskSnapshot}->>'captureSource' = ${RiskCaptureSource.Broker}`,
					),
				),
			);
	});
	const [first, ...rest] = updates;
	if (first) await db.batch([first, ...rest]);
}

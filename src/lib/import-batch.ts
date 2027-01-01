import type { ImportedAdjustment } from "./adjustment-import";
import type { BatchFormat } from "./csv-format";
import type { OpeningQuestion } from "./fill-positions";
import type { CsvRow, ImportRowIssue } from "./import-values";
import type { PnlCalculationSnapshot } from "./pnl-context";
import type { ExecutionKind } from "./position";
import type { ImportedTrade } from "./trade-import";
import type { InitialRiskSnapshot } from "./trade-risk-schema";

export const ImportKind = {
	Trades: "trades",
	Adjustments: "adjustments",
} as const;
export type ImportKind = (typeof ImportKind)[keyof typeof ImportKind];
/** One statement has both kinds of record, so that it applies and undoes as one import. */
export const ImportBatchKind = {
	...ImportKind,
	Statement: "statement",
} as const;
export type ImportBatchKind =
	(typeof ImportBatchKind)[keyof typeof ImportBatchKind];
export const ImportAction = {
	Insert: "insert",
	Duplicate: "duplicate",
	Superseded: "superseded",
	Adopt: "adopt",
	Correct: "correct",
	Exclude: "exclude",
	Ambiguous: "ambiguous",
	Error: "error",
	Reimport: "reimport",
} as const;
export type ImportAction = (typeof ImportAction)[keyof typeof ImportAction];
/** One entry or exit of a position. */
export type BrokerFill = {
	kind: ExecutionKind;
	executedAt: string;
	price: string;
	quantity: string;
	fees: string;
	exitQuoteToAccountRate: string | null;
	/** What the platform paid for an exit, after all costs. */
	realizedPnl: string | null;
	sourceTradeId: number | null;
};
export type BrokerTrade = {
	kind: typeof ImportKind.Trades;
	symbol: string;
	side: string;
	status: string;
	entryDate: string;
	entryPrice: string;
	quantity: string;
	exitDate: string | null;
	exitPrice: string | null;
	fees: string;
	netPnl: string | null;
	returnPercent: string | null;
	brokerSource: string | null;
	brokerTicket: string | null;
	brokerProfit: string | null;
	brokerCommission: string | null;
	brokerSwap: string | null;
	brokerCloseReason: string | null;
	importHash: string | null;
	/** How JotTrade calculated the result, when the file has none. Without the key, the import does not touch it. */
	pnlCalculation?: PnlCalculationSnapshot | null;
	/** Without the key, the import does not touch the fills of the trade. */
	fills?: BrokerFill[];
};
export type BrokerAdjustment = {
	kind: typeof ImportKind.Adjustments;
	occurredAt: string;
	amount: string;
	entryKind: string;
	brokerSource: string | null;
	brokerAdjustment: ImportedAdjustment | null;
	importHash: string | null;
};
export type BrokerRecord = BrokerTrade | BrokerAdjustment;
export type ImportCandidate = {
	id: number;
	revision: number;
	snapshot: BrokerRecord;
	reason: string;
	initialRiskAmount?: string | null;
	initialRiskSnapshot?: InitialRiskSnapshot | null;
	isGroupedLeg?: boolean;
	/** The trader deleted this trade, and a restore can still bring it back. */
	isInBin?: boolean;
};
export type ImportLevels = { stop: string | null; target: string | null };
/** Why a row of a file is not a trade. It is not an error. */
export const LeftOut = {
	Cancelled: "cancelled",
	NotFilled: "not-filled",
	OtherAccount: "other-account",
	Side: "side",
	Total: "total",
	Option: "option",
	Conversion: "conversion",
	OtherCurrency: "other-currency",
	UnknownAsset: "unknown-asset",
} as const;
export type LeftOut = (typeof LeftOut)[keyof typeof LeftOut];
/** What only a row of a file with matched columns has. */
export type FileRowFacts = {
	/** The identity of the row as it is in the file. `fingerprint` is the identity of the trade that JotTrade read. */
	sourceFingerprint?: string;
	/** Something that the trader must know, for example a time that came twice. */
	hints?: string[];
	leftOut?: LeftOut;
	/** What only the trader knows about the start of a position that JotTrade made from fills. */
	question?: OpeningQuestion;
	/** Null when the file has no stop and no target. */
	levels?: ImportLevels | null;
};
export type ImportPreviewRow = FileRowFacts & {
	rowNumber: number;
	source: CsvRow;
	originalSource?: CsvRow;
	issues: ImportRowIssue[];
	record: BrokerRecord | null;
	fingerprint: string | null;
	legacyHash: string | null;
	action: ImportAction;
	reason: string;
	candidates: ImportCandidate[];
	occurrence: number;
	targetId: number | null;
	expectedRevision: number | null;
};
export type ImportDecision = {
	rowNumber: number;
	action: ImportAction;
	targetId?: number;
	expectedRevision?: number;
	source?: CsvRow;
};
export type ImportOutcome = {
	rowNumber: number;
	action: ImportAction;
	reason: string;
	recordId: number | null;
	fingerprint: string | null;
	occurrence: number;
	before: BrokerRecord | null;
	after: BrokerRecord | null;
	afterRevision: number | null;
	undoState: "pending" | "undone" | "protected" | "none";
	undoReason: string | null;
};
export type ImportSummary = {
	warnings: string[];
	rows: number;
	counts: Partial<Record<ImportAction, number>>;
	gross: string;
	commission: string;
	swap: string;
	sourceNet: string;
	openRows: number;
	openNet: string;
	accountDelta: string;
	expectedAccountDelta: string;
	expectedMutations: number;
	actualMutations: number | null;
	accountBefore: string | null;
	accountAfter: string | null;
	reconciled: boolean | null;
	unknownAmounts: number;
	excluded: number;
};
export type ImportReceipt = {
	id: string;
	revision: number;
	portfolioId: number;
	sourceCurrency: string;
	fileName: string;
	kind: ImportBatchKind;
	state: string;
	summary: ImportSummary;
	outcomes: ImportOutcome[];
	rows: ImportPreviewRow[];
	createdAt: Date | string;
	expiresAt: Date | string;
	/** The connection whose sync made this batch. A CSV import has none. */
	brokerConnectionId?: number | null;
	/** How the columns of the file were matched. An Exness file has none. */
	format?: BatchFormat | null;
};
/** A receipt without its records. `getImportBatch` returns the records. */
export type ImportReceiptHead = Omit<ImportReceipt, "rows" | "outcomes">;
export type ImportParsedValue = ImportedTrade | ImportedAdjustment;
export type ImportCommitPlan = ImportOutcome & {
	expectedRevision: number | null;
	expectedImportHash: string | null;
	notes: string | null;
	source: CsvRow;
	originalSource?: CsvRow;
} & Pick<FileRowFacts, "sourceFingerprint" | "levels">;

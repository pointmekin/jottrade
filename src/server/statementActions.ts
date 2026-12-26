import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadAccountBalances } from "@/db/account-balances";
import {
	createImportBatch,
	discardExpiredImportStages,
	importReceipt,
} from "@/db/import-batches";
import { loadStatementMatches } from "@/db/import-records";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { statementSchema } from "@/lib/exness-statement";
import { sha256Hex } from "@/lib/hash";
import { ImportBatchKind, ImportKind } from "@/lib/import-batch";
import { MAX_IMPORT_ROWS, parseImportSource } from "@/lib/import-source";
import type { CsvRow } from "@/lib/import-values";
import { authMiddleware } from "./auth-middleware";

/** Stages the trades and the account entries of one Exness statement as one import. */
export const stageStatement = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			portfolioId: z.number().int().positive(),
			fileName: z.string().trim().min(1).max(255),
			statement: statementSchema,
		}),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const { portfolioId, statement } = data;
		const portfolio = await requireOwnedPortfolio(userId, portfolioId);
		const accountCurrency = portfolio.currency ?? DEFAULT_CURRENCY;
		if (accountCurrency !== statement.currency)
			throw Error(
				`This statement is in ${statement.currency}, and ${portfolio.name} is in ${accountCurrency}. Choose an account in ${statement.currency}.`,
			);
		const records = statement.trades.length + statement.entries.length;
		if (!records)
			throw Error(
				"This statement has no closed trades, deposits or withdrawals. Download it again with an earlier start date.",
			);
		if (records > MAX_IMPORT_ROWS)
			throw Error(`One import can have ${MAX_IMPORT_ROWS} records.`);
		await discardExpiredImportStages(userId);
		const parse = (kind: ImportKind, rows: CsvRow[]) =>
			rows.length
				? parseImportSource(
						userId,
						portfolioId,
						kind,
						statement.currency,
						rows,
						Object.keys(rows[0]),
					)
				: [];
		const parsed = [
			...(await parse(ImportKind.Trades, statement.trades)),
			...(await parse(ImportKind.Adjustments, statement.entries)),
		].map((row, index) => ({ ...row, rowNumber: index + 2 }));
		const unreadable = parsed.find((row) => row.issues.length);
		if (unreadable)
			throw Error(
				`JotTrade cannot read a record of this statement (${unreadable.issues[0].column}: ${unreadable.issues[0].message}) Nothing was imported.`,
			);
		const [rows, balances] = await Promise.all([
			loadStatementMatches(userId, portfolioId, parsed),
			loadAccountBalances(userId),
		]);
		const batch = await createImportBatch({
			userId,
			portfolioId,
			kind: ImportBatchKind.Statement,
			fileName: data.fileName,
			fileHash: await sha256Hex(JSON.stringify(statement)),
			sourceCurrency: statement.currency,
			rows,
		});
		return {
			batch: importReceipt(batch),
			balanceBefore: balances.get(portfolioId) ?? 0,
		};
	});

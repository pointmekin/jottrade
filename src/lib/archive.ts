export const ARCHIVE_SCHEMA_VERSION = 1;

type WithTradeId = { id: number; screenshots?: string[] | null };

type ArchiveTables<Trade extends WithTradeId> = {
	accounts: unknown[];
	trades: Trade[];
	cashFlows: unknown[];
	propEntries: unknown[];
	strategies: unknown[];
	reviews: unknown[];
	reviewSourceTrades: unknown[];
	reviewSourceCashFlows: unknown[];
	tags: unknown[];
	tradeTags: unknown[];
	savedViews: unknown[];
	savedSymbols: unknown[];
	tradingSessions: unknown[];
	tradeTemplates: unknown[];
	tradeTemplateDefaults: unknown[];
	importFormats: unknown[];
	riskRuleVersions: unknown[];
	tradeExecutions: unknown[];
};

export function buildArchive<Trade extends WithTradeId>(
	tables: ArchiveTables<Trade>,
	exportedAt: Date,
) {
	const attachments = tables.trades.flatMap((trade) =>
		(trade.screenshots ?? []).map((url) => ({ tradeId: trade.id, url })),
	);
	return {
		format: "jottrade-archive",
		schemaVersion: ARCHIVE_SCHEMA_VERSION,
		exportedAt: exportedAt.toISOString(),
		conventions: {
			timestamps:
				"ISO 8601 in UTC (suffix Z). A review period date is a trading day: it ends at the hour dayEndsAtSnapshot (0 is midnight) in the zone timezoneSnapshot of the review.",
			decimals:
				"Prices, amounts and P&L are decimal strings as stored. Do not parse them as floats.",
			currency:
				"Money fields are in the currency of the owning account (accounts[].currency). Each of propEntries has its own currency.",
			attachments:
				"Screenshots are referenced by URL and are not bundled. Download them separately to keep them.",
			sample:
				"The sample account and its invented trades are never in this file.",
		},
		counts: {
			accounts: tables.accounts.length,
			trades: tables.trades.length,
			cashFlows: tables.cashFlows.length,
			propEntries: tables.propEntries.length,
			strategies: tables.strategies.length,
			reviews: tables.reviews.length,
			tags: tables.tags.length,
			savedViews: tables.savedViews.length,
			savedSymbols: tables.savedSymbols.length,
			tradingSessions: tables.tradingSessions.length,
			tradeTemplates: tables.tradeTemplates.length,
			importFormats: tables.importFormats.length,
			riskRuleVersions: tables.riskRuleVersions.length,
			tradeExecutions: tables.tradeExecutions.length,
			attachments: attachments.length,
		},
		accounts: tables.accounts,
		trades: tables.trades,
		cashFlows: tables.cashFlows,
		propEntries: tables.propEntries,
		strategies: tables.strategies,
		reviews: tables.reviews,
		reviewSourceTrades: tables.reviewSourceTrades,
		reviewSourceCashFlows: tables.reviewSourceCashFlows,
		tags: tables.tags,
		tradeTags: tables.tradeTags,
		savedViews: tables.savedViews,
		savedSymbols: tables.savedSymbols,
		tradingSessions: tables.tradingSessions,
		tradeTemplates: tables.tradeTemplates,
		tradeTemplateDefaults: tables.tradeTemplateDefaults,
		importFormats: tables.importFormats,
		riskRuleVersions: tables.riskRuleVersions,
		tradeExecutions: tables.tradeExecutions,
		attachments,
	};
}

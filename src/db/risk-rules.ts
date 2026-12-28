import { and, desc, eq, type SQL, sql } from "drizzle-orm";
import { db } from "@/db";
import { inCurrency, lockPortfolioInCurrency } from "@/db/portfolios";
import { portfolios, riskRuleVersions } from "@/db/schema";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import {
	hasRiskRules,
	type RiskRules,
	storedRiskRulesSchema,
} from "@/lib/risk-rules";

const NO_TIMEZONE = "Choose your review timezone first.";

async function requireRulesAccount(userId: string, portfolioId: number) {
	const [account] = await db
		.select({
			reviewTimezone: portfolios.reviewTimezone,
			dayEndsAt: portfolios.dayEndsAt,
			currency: portfolios.currency,
		})
		.from(portfolios)
		.where(and(eq(portfolios.id, portfolioId), eq(portfolios.userId, userId)));
	if (!account) throw new Error("Account not found.");
	return account;
}

export async function loadRiskRules(userId: string, portfolioId: number) {
	const { reviewTimezone, dayEndsAt } = await requireRulesAccount(
		userId,
		portfolioId,
	);
	const [last] = await db
		.select({
			version: riskRuleVersions.version,
			rules: riskRuleVersions.rules,
			timezone: riskRuleVersions.timezone,
			dayEndsAt: riskRuleVersions.dayEndsAt,
			effectiveFrom: riskRuleVersions.effectiveFrom,
		})
		.from(riskRuleVersions)
		.where(
			and(
				eq(riskRuleVersions.portfolioId, portfolioId),
				eq(riskRuleVersions.userId, userId),
			),
		)
		.orderBy(desc(riskRuleVersions.version))
		.limit(1);
	const current = last
		? { ...last, rules: storedRiskRulesSchema.parse(last.rules) }
		: null;
	return { current, reviewTimezone, dayEndsAt };
}

/** The latest version of the account `p`. */
const latest = (value: SQL) =>
	sql`(SELECT ${value} FROM risk_rule_versions r WHERE r.portfolio_id = p.id ORDER BY r.version DESC LIMIT 1)`;

/**
 * Inserts the next version with the day of the account. A version starts at the
 * start of its save minute, because entry dates have minute precision: a trade
 * logged in the save minute uses the new version. A second save in the same
 * minute starts at the save instant, so a trade logged between the two saves
 * keeps the earlier version. The account `p` must be locked.
 */
const insertVersion = (
	userId: string,
	portfolioId: number,
	{ rules, when }: { rules: SQL; when: SQL },
) =>
	db.execute<{ version: number }>(sql`
			INSERT INTO risk_rule_versions (user_id, portfolio_id, version, rules, timezone, day_ends_at, effective_from)
			SELECT p.user_id, p.id,
				coalesce((SELECT max(r.version) FROM risk_rule_versions r WHERE r.portfolio_id = p.id), 0) + 1,
				${rules}, p.review_timezone, p.day_ends_at,
				CASE WHEN EXISTS (
					SELECT 1 FROM risk_rule_versions r
					WHERE r.portfolio_id = p.id AND r.effective_from >= date_trunc('minute', now())
				) THEN now() ELSE date_trunc('minute', now()) END
			FROM portfolios p
			WHERE p.id = ${portfolioId} AND p.user_id = ${userId} AND p.review_timezone IS NOT NULL
				AND ${when}
			RETURNING version`);

/**
 * Writes nothing when the rules and the day of the account equal the latest
 * version, or when the account has no version and the rules are empty.
 */
export async function appendRiskRuleVersion(
	userId: string,
	portfolioId: number,
	rules: RiskRules,
) {
	const account = await requireRulesAccount(userId, portfolioId);
	const { reviewTimezone } = account;
	const currency = account.currency ?? DEFAULT_CURRENCY;
	if (!reviewTimezone) throw new Error(NO_TIMEZONE);
	const saved = sql`${JSON.stringify(rules)}::jsonb`;
	const isSame = latest(
		sql`r.rules = ${saved} AND r.timezone = p.review_timezone AND r.day_ends_at = p.day_ends_at`,
	);
	const results = await inCurrency({ userId, portfolioId }, currency, () =>
		db.batch([
			lockPortfolioInCurrency(userId, portfolioId, currency),
			insertVersion(userId, portfolioId, {
				rules: saved,
				when: sql`NOT coalesce(${isSame}, ${!hasRiskRules(rules)})`,
			}),
		]),
	);
	return { saved: results[1].rows.length > 0 };
}

/**
 * The same limits with the new day of the account, so the checks from now on use
 * it and the old ones do not change. Nothing without rules, or when only the time
 * zone changed and the day ends at midnight: the trader then saves the rules, as
 * before the setting.
 */
export function insertVersionForNewDay(userId: string, portfolioId: number) {
	const isOtherDay = latest(
		sql`(r.timezone <> p.review_timezone OR r.day_ends_at <> p.day_ends_at) AND (r.day_ends_at <> 0 OR p.day_ends_at <> 0)`,
	);
	return insertVersion(userId, portfolioId, {
		rules: latest(sql`r.rules`),
		when: sql`coalesce(${isOtherDay}, false)`,
	});
}

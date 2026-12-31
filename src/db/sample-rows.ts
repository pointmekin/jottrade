import { type AnyColumn, sql } from "drizzle-orm";
import { strategies, tags } from "@/db/schema";

/** The row belongs to an account of the trader, not to the sample account. */
export const inOwnAccount = (portfolioId: AnyColumn | number) =>
	sql`NOT EXISTS (SELECT 1 FROM portfolios sample WHERE sample.id = ${portfolioId} AND sample.is_sample)`;

/** The sample made it, and no trade of another account uses it. A trade in the bin counts, because it can come back. */
export const isOnlySampleStrategy = sql`(${strategies.sampleAccountId} IS NOT NULL AND NOT EXISTS (
 SELECT 1 FROM trades own WHERE own.user_id = ${strategies.userId} AND own.setup_id = ${strategies.id} AND own.portfolio_id <> ${strategies.sampleAccountId}))`;

/** As `isOnlySampleStrategy`. */
export const isOnlySampleTag = sql`(${tags.sampleAccountId} IS NOT NULL AND NOT EXISTS (
 SELECT 1 FROM trade_tags link JOIN trades own ON own.id = link.trade_id WHERE link.tag_id = ${tags.id} AND own.portfolio_id <> ${tags.sampleAccountId}))`;

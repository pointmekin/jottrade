import { z } from "zod";

const ACCOUNT_GROUP_LIMIT = 500;

/**
 * "All accounts": the accounts that the page names. The ids are a wish, not a
 * proof: the server keeps only the accounts of the user that have this currency.
 */
export const accountGroupSchema = z.object({
	currency: z.string().length(3),
	ids: z.array(z.number().int().positive()).max(ACCOUNT_GROUP_LIMIT),
});

export type AccountGroupScope = z.infer<typeof accountGroupSchema>;

/** One account, or several accounts together. */
export const accountScopeSchema = z.union([
	z.number().int().positive(),
	accountGroupSchema,
]);

export type AccountScope = z.infer<typeof accountScopeSchema>;

export const isAccountGroup = (
	portfolioId: AccountScope | undefined,
): portfolioId is AccountGroupScope => typeof portfolioId === "object";

import { createServerFn } from "@tanstack/react-start";
import { loadAccounts } from "@/db/account-history";
import { resolveAccounts } from "@/db/account-scope";
import { summarizeAccounts } from "@/lib/account-totals";
import { analysisScopeSchema, toDateRange } from "@/lib/analysis-scope";
import { clockOf } from "@/lib/trading-day";
import { authMiddleware } from "./auth-middleware";

export const getAnalytics = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(analysisScopeSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		// The whole history loads because the window needs the balance carried into it.
		const accounts = await loadAccounts(
			userId,
			await resolveAccounts(userId, data),
		);
		return summarizeAccounts(
			accounts.map(({ scope, history, matching }) => ({
				history,
				matching,
				range: toDateRange(scope),
				clock: clockOf(scope),
			})),
		);
	});

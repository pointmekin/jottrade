import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { portfolios } from "@/db/schema";
import { type AccountScope, isAccountGroup } from "@/lib/account-scope";
import type { TradeFilter } from "@/lib/analysis-scope";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import {
	boundEnd,
	boundStart,
	clockOf,
	type DayClock,
	screenClock,
} from "@/lib/trading-day";

type AccountRef = { portfolioId: AccountScope };
type OneAccount<T> = Omit<T, "portfolioId"> & { portfolioId: number };
type Request = AccountRef & Partial<DayClock>;

const readGroupAccounts = (userId: string, ids: number[]) =>
	db
		.select({
			id: portfolios.id,
			currency: portfolios.currency,
			reviewTimezone: portfolios.reviewTimezone,
			dayEndsAt: portfolios.dayEndsAt,
		})
		.from(portfolios)
		.where(and(eq(portfolios.userId, userId), inArray(portfolios.id, ids)))
		.orderBy(desc(portfolios.isDefault), asc(portfolios.id));

function withBounds<T extends Partial<DayClock>>(request: T): T {
	const { dateFrom, dateTo } = request as Pick<
		TradeFilter,
		"dateFrom" | "dateTo"
	>;
	const clock = clockOf(request);
	return {
		...request,
		...(dateFrom && { dateFrom: boundStart(dateFrom, clock) }),
		...(dateTo && { dateTo: boundEnd(dateTo, clock) }),
	};
}

/**
 * One request for each account of the scope, in one read for all of them. Each
 * has the trading day of its account, and the bounds of the period on that day.
 *
 * A group keeps only the accounts of the user in its currency, so two currencies
 * never add up. It can be empty: then the caller must read nothing. One account
 * needs no read here, because each query also asks for the user.
 */
export async function resolveEach<T extends Request>(
	userId: string,
	requests: T[],
): Promise<OneAccount<T>[][]> {
	const ids = requests.flatMap(({ portfolioId }) =>
		isAccountGroup(portfolioId) ? portfolioId.ids : [],
	);
	const owned = ids.length
		? await readGroupAccounts(userId, [...new Set(ids)])
		: [];
	return requests.map((request) => {
		const { portfolioId } = request;
		if (!isAccountGroup(portfolioId))
			return [withBounds({ ...request, portfolioId })];
		const device = clockOf({ timeZone: request.timeZone });
		const asked = new Set(portfolioId.ids);
		return owned
			.filter(
				({ id, currency }) =>
					asked.has(id) &&
					(currency ?? DEFAULT_CURRENCY) === portfolioId.currency,
			)
			.map((account) =>
				withBounds({
					...request,
					...screenClock(account, device),
					portfolioId: account.id,
				}),
			);
	});
}

export async function resolveAccounts<T extends Request>(
	userId: string,
	request: T,
) {
	const [accounts] = await resolveEach(userId, [request]);
	return accounts;
}

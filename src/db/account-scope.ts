import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { loadLosingAddIds } from "@/db/losing-adds";
import { accountInUse } from "@/db/portfolios";
import { portfolios } from "@/db/schema";
import { loadSessions } from "@/db/trading-sessions";
import { type AccountScope, isAccountGroup } from "@/lib/account-scope";
import type { AccountFilter, TradeFilter } from "@/lib/analysis-scope";
import { DEFAULT_CURRENCY } from "@/lib/currency";
import { HabitGroup } from "@/lib/insights";
import {
	boundEnd,
	boundStart,
	clockOf,
	type DayClock,
	screenClock,
} from "@/lib/trading-day";

type AccountRef = { portfolioId: AccountScope };
type OneAccount<T> = Omit<T, "portfolioId"> & { portfolioId: number };
type LosingAddIds = Pick<AccountFilter, "losingAddIds">;
type Sessions = Pick<AccountFilter, "sessions">;
type Resolved<T> = OneAccount<T> & LosingAddIds & Sessions;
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
		.where(
			and(
				eq(portfolios.userId, userId),
				inArray(portfolios.id, ids),
				eq(portfolios.isSample, false),
				accountInUse,
			),
		)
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
 * never add up. It never has the sample account or
 * an archived one. It can be empty: then the caller must read nothing. One account
 * needs no read of the account, because each query also asks for the user.
 */
export async function resolveEach<T extends Request>(
	userId: string,
	requests: T[],
): Promise<Resolved<T>[][]> {
	const ids = requests.flatMap(({ portfolioId }) =>
		isAccountGroup(portfolioId) ? portfolioId.ids : [],
	);
	const owned = ids.length
		? await readGroupAccounts(userId, [...new Set(ids)])
		: [];
	const resolved = requests.map((request) => {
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
	return withSessions(userId, await withLosingAdds(userId, resolved));
}

const asksLosingAdds = (request: object) =>
	(request as Pick<TradeFilter, "habits">).habits?.includes(
		HabitGroup.AddedToLosing,
	);

/** One read for all requests that filter by an add to a losing trade. */
async function withLosingAdds<T extends { portfolioId: number }>(
	userId: string,
	requests: T[][],
): Promise<(T & LosingAddIds)[][]> {
	const asked = requests.flat().filter(asksLosingAdds);
	if (asked.length === 0) return requests;
	const ids = await loadLosingAddIds(userId, [
		...new Set(asked.map(({ portfolioId }) => portfolioId)),
	]);
	return requests.map((accounts) =>
		accounts.map((account) =>
			asksLosingAdds(account)
				? { ...account, losingAddIds: ids.get(account.portfolioId) ?? [] }
				: account,
		),
	);
}

/** One list for the trader, so each account of the scope uses the same one. */
async function withSessions<T extends object>(
	userId: string,
	requests: T[][],
): Promise<(T & Sessions)[][]> {
	const isAsked = requests
		.flat()
		.some((request) => (request as Pick<TradeFilter, "session">).session);
	if (!isAsked) return requests;
	const sessions = await loadSessions(userId);
	return requests.map((accounts) =>
		accounts.map((account) => ({ ...account, sessions })),
	);
}

export async function resolveAccounts<T extends Request>(
	userId: string,
	request: T,
) {
	const [accounts] = await resolveEach(userId, [request]);
	return accounts;
}

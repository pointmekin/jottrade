import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
	readCatchUpCard,
	readCatchUpEnd,
	readCatchUpNext,
	readCatchUpRound,
} from "@/db/catch-up";
import { requireOwnedPortfolio } from "@/db/portfolios";
import { CATCH_UP_ROUND_SIZE, laterIdsSchema } from "@/lib/catch-up";
import { isNamedTimeZone } from "@/lib/date";
import { reviewDaySchema } from "@/lib/review-period";
import { accountClock } from "@/lib/trading-day";
import { authMiddleware } from "./auth-middleware";

const portfolioId = z.number().int().positive();
const roundScope = z.object({
	portfolioId,
	later: laterIdsSchema,
	/** The zone of the device, for an account that has no review time zone yet. */
	timeZone: z.string().refine(isNamedTimeZone, "Invalid IANA timezone"),
});

type OwnedAccount = Awaited<ReturnType<typeof requireOwnedPortfolio>>;

const reviewDay = (
	{ reviewTimezone, dayEndsAt }: OwnedAccount,
	timeZone: string,
) => accountClock({ timezone: reviewTimezone ?? timeZone, dayEndsAt });

export const getCatchUpRound = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(roundScope)
	.handler(async ({ data: { timeZone, ...data }, context }) => {
		const { userId } = context;
		const account = await requireOwnedPortfolio(userId, data.portfolioId);
		return readCatchUpRound({
			...data,
			userId,
			clock: reviewDay(account, timeZone),
		});
	});

/** Only the results, because Home and Reviews show no card. */
export const getCatchUpNext = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(roundScope)
	.handler(async ({ data: { timeZone, ...data }, context }) => {
		const { userId } = context;
		const account = await requireOwnedPortfolio(userId, data.portfolioId);
		return readCatchUpNext({
			...data,
			userId,
			clock: reviewDay(account, timeZone),
		});
	});

export const getCatchUpCard = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(z.object({ portfolioId, id: z.number().int().positive() }))
	.handler(async ({ data, context }) => {
		const { userId } = context;
		await requireOwnedPortfolio(userId, data.portfolioId);
		return readCatchUpCard(userId, data.portfolioId, data.id);
	});

export const getCatchUpEnd = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		roundScope.extend({
			lastId: z.number().int().nonnegative(),
			days: z.array(reviewDaySchema).max(CATCH_UP_ROUND_SIZE),
		}),
	)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const { timeZone, lastId, days, ...scope } = data;
		const account = await requireOwnedPortfolio(userId, data.portfolioId);
		return readCatchUpEnd(
			{ ...scope, userId, clock: reviewDay(account, timeZone) },
			{ lastId, days },
		);
	});

export type CatchUpRoundData = Awaited<ReturnType<typeof getCatchUpRound>>;
export type CatchUpTrade = CatchUpRoundData["cards"][number];

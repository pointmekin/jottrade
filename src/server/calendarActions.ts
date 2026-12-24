import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { hasAnyTrade, loadCalendarDays } from "@/db/calendar-days";
import { analysisScopeSchema } from "@/lib/analysis-scope";
import { toDailyResults } from "@/lib/calendar-days";
import { authMiddleware } from "./auth-middleware";

const calendarSchema = analysisScopeSchema.extend({
	year: z.number(),
	month: z.number(),
	from: z.iso.datetime(),
	to: z.iso.datetime(),
});

/** Without `from`, the days start at the first trade. The end is not in the range. */
const dailyResultsSchema = analysisScopeSchema
	.omit({ dateFrom: true, dateTo: true })
	.extend({ from: z.iso.datetime().optional(), to: z.iso.datetime() });

/** The month inside the period. The period end is inclusive; the month end is not. */
function monthInPeriod(data: z.infer<typeof calendarSchema>) {
	const periodFrom = data.dateFrom ? Date.parse(data.dateFrom) : -Infinity;
	const periodTo = data.dateTo ? Date.parse(data.dateTo) + 1 : Infinity;
	return {
		from: new Date(Math.max(Date.parse(data.from), periodFrom)),
		to: new Date(Math.min(Date.parse(data.to), periodTo)),
	};
}

export const getCalendarData = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(calendarSchema)
	.handler(async ({ data, context }) => {
		const range = monthInPeriod(data);
		if (range.from >= range.to) return {};
		return loadCalendarDays(context.userId, data, range);
	});

/** The bars of the period strip: trades and result per day, in one read. */
export const getDailyResults = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(dailyResultsSchema)
	.handler(async ({ data, context }) => {
		const { userId } = context;
		const days = toDailyResults(
			await loadCalendarDays(userId, data, {
				from: new Date(data.from ?? 0),
				to: new Date(data.to),
			}),
		);
		const hasTrades =
			Object.keys(days).length > 0 ||
			(await hasAnyTrade(userId, data.portfolioId));
		return { days, hasTrades };
	});

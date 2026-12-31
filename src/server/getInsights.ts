import { createServerFn } from "@tanstack/react-start";
import { loadHabitInsights } from "@/db/habit-insights";
import { loadPerformanceInsights } from "@/db/performance";
import { analysisScopeSchema } from "@/lib/analysis-scope";
import { authMiddleware } from "./auth-middleware";

export const getPerformanceInsights = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(analysisScopeSchema)
	.handler(({ data, context }) =>
		loadPerformanceInsights(context.userId, data),
	);

export type PerformanceInsights = Awaited<
	ReturnType<typeof getPerformanceInsights>
>;

export const getHabitInsights = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(analysisScopeSchema)
	.handler(({ data, context }) => loadHabitInsights(context.userId, data));

export type HabitInsights = Awaited<ReturnType<typeof getHabitInsights>>;

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadChartView, saveChartView } from "@/db/chart-preferences";
import { chartViewSchema } from "@/lib/chart-view";
import { authMiddleware } from "./auth-middleware";

export const getChartView = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.handler(({ context }) => loadChartView(context.userId));

export const updateChartView = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(z.object({ view: chartViewSchema }))
	.handler(({ data, context }) => saveChartView(context.userId, data.view));

import { createServerFn } from "@tanstack/react-start";
import { loadAnalytics } from "@/db/performance";
import { analysisScopeSchema } from "@/lib/analysis-scope";
import { authMiddleware } from "./auth-middleware";

export const getAnalytics = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(analysisScopeSchema)
	.handler(({ data, context }) => loadAnalytics(context.userId, data));

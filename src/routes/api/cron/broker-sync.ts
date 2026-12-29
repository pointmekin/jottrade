import { createFileRoute } from "@tanstack/react-router";
import { isCronRequest, runDailyJob } from "@/broker/scheduled-sync";

/** The one daily job: the broker sync, and the removal of old deleted trades. vite.config.ts sets the schedule. */
export const Route = createFileRoute("/api/cron/broker-sync")({
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) => {
				if (!isCronRequest(request))
					return new Response("Unauthorized", { status: 401 });
				const { isComplete, report } = await runDailyJob();
				return Response.json(report, { status: isComplete ? 200 : 500 });
			},
		},
	},
});

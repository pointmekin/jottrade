import { createFileRoute } from "@tanstack/react-router";
import { isCronRequest, syncAllStale } from "@/broker/scheduled-sync";

/** vite.config.ts sets the schedule. */
export const Route = createFileRoute("/api/cron/broker-sync")({
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) =>
				isCronRequest(request)
					? Response.json(await syncAllStale())
					: new Response("Unauthorized", { status: 401 }),
		},
	},
});

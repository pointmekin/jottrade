import { createFileRoute } from "@tanstack/react-router";
import { isDatabaseUp } from "@/db/health";

/** Docker calls this address. The answer is 200 only when the server and the database work. */
export const Route = createFileRoute("/api/health")({
	server: {
		handlers: {
			GET: async () => {
				const isUp = await isDatabaseUp();
				return Response.json(
					{ database: isUp ? "ok" : "failed" },
					{
						status: isUp ? 200 : 503,
						headers: { "cache-control": "no-store" },
					},
				);
			},
		},
	},
});

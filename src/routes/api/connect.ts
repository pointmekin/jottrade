import { createFileRoute } from "@tanstack/react-router";
import { encodeRequest } from "@/lib/ai-connection";

/** Better Auth sends the browser here with the signed request of an AI tool. */
export const Route = createFileRoute("/api/connect")({
	server: {
		handlers: {
			GET: ({ request }) => {
				const query = new URL(request.url).search.slice(1);
				return new Response(null, {
					status: 302,
					headers: {
						location: `/connect?request=${encodeRequest(query)}`,
						"cache-control": "no-store",
					},
				});
			},
		},
	},
});

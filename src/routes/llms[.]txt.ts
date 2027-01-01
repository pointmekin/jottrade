import { createFileRoute } from "@tanstack/react-router";
import { serverSetup } from "@/lib/server-setup";
import { llmsText, siteOrigin } from "@/lib/site-files";

/** What JotTrade is, for an AI tool. It also says if this server has a connection for AI tools. */
export const Route = createFileRoute("/llms.txt")({
	server: {
		handlers: {
			GET: ({ request }) =>
				new Response(llmsText(siteOrigin(request), serverSetup.aiConnections), {
					headers: { "content-type": "text/plain; charset=utf-8" },
				}),
		},
	},
});

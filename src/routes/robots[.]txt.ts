import { createFileRoute } from "@tanstack/react-router";
import { robotsText, siteOrigin } from "@/lib/site-files";

/** Not a file in `public/`, because it names the address of this server. */
export const Route = createFileRoute("/robots.txt")({
	server: {
		handlers: {
			GET: ({ request }) =>
				new Response(robotsText(siteOrigin(request)), {
					headers: { "content-type": "text/plain; charset=utf-8" },
				}),
		},
	},
});

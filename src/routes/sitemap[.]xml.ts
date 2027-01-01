import { createFileRoute } from "@tanstack/react-router";
import { sitemapText, siteOrigin } from "@/lib/site-files";

/** Not a file in `public/`, because it names the address of this server. */
export const Route = createFileRoute("/sitemap.xml")({
	server: {
		handlers: {
			GET: ({ request }) =>
				new Response(sitemapText(siteOrigin(request)), {
					headers: { "content-type": "application/xml; charset=utf-8" },
				}),
		},
	},
});

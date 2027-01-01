import { createFileRoute } from "@tanstack/react-router";
import { AiToolsPage } from "@/components/ai/ai-tools-page";
import { pageTitle } from "@/lib/page-title";

/** The build makes this page once for all servers, so it names no address of a server. */
export const Route = createFileRoute("/ai-tools")({
	head: () => ({
		meta: [
			...pageTitle("AI tools")().meta,
			{
				name: "description",
				content:
					"How to let an AI tool read your JotTrade journal, what it can read, what leaves the journal, and how to end the connection.",
			},
		],
	}),
	component: AiToolsPage,
});

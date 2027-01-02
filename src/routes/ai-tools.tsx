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
					"Connect your JotTrade trading journal to Claude, ChatGPT or Codex and ask about your trades, rules and mistakes.",
			},
		],
	}),
	component: AiToolsPage,
});

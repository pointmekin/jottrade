import { createFileRoute } from "@tanstack/react-router";
import { ConnectPage } from "@/components/ai/connect-page";
import { connectRequestSchema } from "@/lib/ai-connection";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/connect")({
	validateSearch: connectRequestSchema.partial().catch({}),
	head: pageTitle("Connect an AI tool"),
	// Another site must not show this page in a frame and lead a click to "Allow".
	headers: () => ({
		"content-security-policy": "frame-ancestors 'none'",
		"x-frame-options": "DENY",
		"referrer-policy": "no-referrer",
	}),
	component: Page,
});

function Page() {
	const { request } = Route.useSearch();
	return <ConnectPage request={request} />;
}

import { createFileRoute } from "@tanstack/react-router";
import { ConnectPage } from "@/components/ai/connect-page";
import { connectRequestSchema, NO_FRAME } from "@/lib/ai-connection";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/connect")({
	validateSearch: connectRequestSchema.partial().catch({}),
	head: pageTitle("Connect an AI tool"),
	headers: () => ({ ...NO_FRAME, "referrer-policy": "no-referrer" }),
	component: Page,
});

function Page() {
	const { request } = Route.useSearch();
	return <ConnectPage request={request} />;
}

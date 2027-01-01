import { createFileRoute } from "@tanstack/react-router";
import { TradingSessionsSettings } from "@/components/settings/trading-sessions-settings";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/settings/sessions")({
	head: pageTitle("Trading sessions"),
	component: TradingSessionsSettings,
});

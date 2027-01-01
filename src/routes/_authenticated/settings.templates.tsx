import { createFileRoute } from "@tanstack/react-router";
import { TradeTemplatesSettings } from "@/components/settings/trade-templates-settings";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/settings/templates")({
	head: pageTitle("Templates"),
	component: TradeTemplatesSettings,
});

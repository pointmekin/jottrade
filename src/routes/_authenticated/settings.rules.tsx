import { createFileRoute } from "@tanstack/react-router";
import { RiskRulesSettings } from "@/components/settings/risk-rules-settings";
import { pageTitle } from "@/lib/page-title";
import { ruleSuggestionSchema } from "@/lib/rule-suggestion";

export const Route = createFileRoute("/_authenticated/settings/rules")({
	validateSearch: ruleSuggestionSchema,
	head: pageTitle("Trading rules"),
	component: RulesSettingsPage,
});

function RulesSettingsPage() {
	return <RiskRulesSettings suggestion={Route.useSearch()} />;
}

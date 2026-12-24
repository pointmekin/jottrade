import { createFileRoute } from "@tanstack/react-router";
import { RiskRulesSettings } from "@/components/settings/risk-rules-settings";

export const Route = createFileRoute("/_authenticated/settings/rules")({
	component: RiskRulesSettings,
});

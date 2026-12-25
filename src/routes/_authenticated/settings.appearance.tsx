import { createFileRoute } from "@tanstack/react-router";
import { AppearanceSettings } from "@/components/settings/appearance-settings";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/settings/appearance")({
	head: pageTitle("Appearance"),
	component: AppearanceSettings,
});

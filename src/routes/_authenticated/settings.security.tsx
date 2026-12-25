import { createFileRoute } from "@tanstack/react-router";
import { SecuritySettings } from "@/components/settings/security-settings";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/settings/security")({
	head: pageTitle("Profile and security"),
	component: SecuritySettings,
});

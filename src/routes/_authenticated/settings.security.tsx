import { createFileRoute } from "@tanstack/react-router";
import { SecuritySettings } from "@/components/settings/security-settings";

export const Route = createFileRoute("/_authenticated/settings/security")({
	component: SecuritySettings,
});

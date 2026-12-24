import { createFileRoute } from "@tanstack/react-router";
import { TagSettings } from "@/components/settings/tag-settings";

export const Route = createFileRoute("/_authenticated/settings/tags")({
	component: TagSettings,
});

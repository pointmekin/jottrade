import { createFileRoute } from "@tanstack/react-router";
import { TagSettings } from "@/components/settings/tag-settings";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/settings/tags")({
	head: pageTitle("Tags and mistakes"),
	component: TagSettings,
});

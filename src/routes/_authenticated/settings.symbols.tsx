import { createFileRoute } from "@tanstack/react-router";
import { SavedSymbolsSettings } from "@/components/settings/saved-symbols-settings";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_authenticated/settings/symbols")({
	head: pageTitle("Saved symbols"),
	component: SavedSymbolsSettings,
});

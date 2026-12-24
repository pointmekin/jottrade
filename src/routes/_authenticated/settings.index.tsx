import { createFileRoute, Navigate, redirect } from "@tanstack/react-router";
import { useIsMobile } from "@/hooks/use-mobile";
import { settingsPages } from "@/lib/settings-pages";

export const Route = createFileRoute("/_authenticated/settings/")({
	beforeLoad: ({ location: { hash } }) => {
		const linked = settingsPages.find(({ url }) => url === `/settings/${hash}`);
		if (linked) throw redirect({ to: linked.url, replace: true });
	},
	component: SettingsIndex,
});

/** A phone shows the list of the layout. A desktop has the list beside a page, so it opens the first one. */
function SettingsIndex() {
	const isMobile = useIsMobile();
	if (isMobile) return null;
	return <Navigate to="/settings/accounts" replace />;
}

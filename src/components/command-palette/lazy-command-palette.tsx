import { CatchBoundary, useHydrated } from "@tanstack/react-router";
import { lazy, Suspense, useEffect } from "react";
import { toast } from "sonner";
import { useCommandShortcut } from "@/hooks/use-command-shortcut";
import { authClient } from "@/lib/auth-client";
import { useCommandPaletteStore } from "@/lib/command-palette-store";

const CommandPalette = lazy(() =>
	import("@/components/command-palette/command-palette").then((module) => ({
		default: module.CommandPalette,
	})),
);

/** Remembers the shortcut until the palette is here, which then opens and takes over the keys. */
function ShortcutOnly() {
	const { data: session } = authClient.useSession();
	const { isOpen, setIsOpen } = useCommandPaletteStore();
	useCommandShortcut({
		enabled: Boolean(session),
		onToggle: () => setIsOpen(!isOpen),
	});
	return null;
}

/** Without a connection, or in an old tab after a release, the code may not load. The page goes on. */
function PaletteFailed() {
	const { isOpen, setIsOpen } = useCommandPaletteStore();
	useEffect(() => {
		if (!isOpen) return;
		setIsOpen(false);
		toast.error("Find or ask did not load. Reload the page.");
	}, [isOpen, setIsOpen]);
	return <ShortcutOnly />;
}

/** Find or ask, loaded after the page. */
export function LazyCommandPalette() {
	const { isOpen, setIsOpen } = useCommandPaletteStore();
	// The public pages have no palette, so it does not wait there for the next person.
	useEffect(() => () => setIsOpen(false), [setIsOpen]);
	// Hydration would wait for the code and show no fallback, so the shortcut would be lost.
	if (!useHydrated()) return null;
	return (
		<CatchBoundary
			getResetKey={() => "find-or-ask"}
			errorComponent={PaletteFailed}
		>
			<Suspense fallback={<ShortcutOnly />}>
				<CommandPalette open={isOpen} onOpenChange={setIsOpen} />
			</Suspense>
		</CatchBoundary>
	);
}

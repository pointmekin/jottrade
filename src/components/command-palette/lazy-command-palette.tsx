import { CatchBoundary } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useCommandShortcut } from "@/hooks/use-command-shortcut";
import { authClient } from "@/lib/auth-client";
import { useCommandPaletteStore } from "@/lib/command-palette-store";

type PaletteModule =
	typeof import("@/components/command-palette/command-palette");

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

/**
 * Find or ask, loaded after the page. It uses no Suspense: React holds the first content
 * of the page for 300 ms after any fallback shows.
 */
export function LazyCommandPalette() {
	const { isOpen, setIsOpen } = useCommandPaletteStore();
	const [palette, setPalette] = useState<PaletteModule>();
	const [hasFailed, setHasFailed] = useState(false);
	// The public pages have no palette, so it does not wait there for the next person.
	useEffect(() => () => setIsOpen(false), [setIsOpen]);
	useEffect(() => {
		import("@/components/command-palette/command-palette").then(
			setPalette,
			() => setHasFailed(true),
		);
	}, []);
	if (hasFailed) return <PaletteFailed />;
	if (!palette) return <ShortcutOnly />;
	return (
		<CatchBoundary
			getResetKey={() => "find-or-ask"}
			errorComponent={PaletteFailed}
		>
			<palette.CommandPalette open={isOpen} onOpenChange={setIsOpen} />
		</CatchBoundary>
	);
}

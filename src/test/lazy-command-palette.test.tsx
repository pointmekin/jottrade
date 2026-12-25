// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LazyCommandPalette } from "@/components/command-palette/lazy-command-palette";
import { useCommandPaletteStore } from "@/lib/command-palette-store";

vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
// The code of the palette never arrives.
vi.mock("@/components/command-palette/command-palette", () => ({
	CommandPalette: () => {
		throw new Promise(() => {});
	},
}));

const pressShortcut = () =>
	fireEvent.keyDown(document, { key: "k", metaKey: true });
const isOpen = () => useCommandPaletteStore.getState().isOpen;

beforeEach(() => useCommandPaletteStore.setState({ isOpen: false }));
afterEach(cleanup);

describe("Find or ask before its code is here", () => {
	it("remembers one shortcut, and forgets it after a second one", () => {
		render(<LazyCommandPalette />);
		pressShortcut();
		expect(isOpen()).toBe(true);
		pressShortcut();
		expect(isOpen()).toBe(false);
	});

	it("does not wait for the next person after it leaves the page", () => {
		const { unmount } = render(<LazyCommandPalette />);
		pressShortcut();
		unmount();
		expect(isOpen()).toBe(false);
	});
});

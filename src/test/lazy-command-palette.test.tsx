// @vitest-environment jsdom
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { Suspense, use } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError } }));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));

type PaletteCode = { CommandPalette: (props: { open: boolean }) => unknown };

function deferred<T>() {
	let resolve: (value: T) => void = () => {};
	let reject: (error: Error) => void = () => {};
	const promise = new Promise<T>((onResolve, onReject) => {
		resolve = onResolve;
		reject = onReject;
	});
	return { promise, resolve, reject };
}

/** A new copy of the component whose palette code arrives, or fails, when the test says so. */
async function setup() {
	const code = deferred<PaletteCode>();
	vi.resetModules();
	vi.doMock("@/components/command-palette/command-palette", () => code.promise);
	const { LazyCommandPalette } = await import(
		"@/components/command-palette/lazy-command-palette"
	);
	const { useCommandPaletteStore } = await import(
		"@/lib/command-palette-store"
	);
	return {
		LazyCommandPalette,
		code,
		isOpen: () => useCommandPaletteStore.getState().isOpen,
	};
}

const pressShortcut = () =>
	fireEvent.keyDown(document, { key: "k", metaKey: true });
const palette: PaletteCode = {
	CommandPalette: ({ open }) => (open ? <p>Palette open</p> : null),
};

beforeEach(() => toastError.mockReset());
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe("Find or ask before its code is here", () => {
	it("remembers one shortcut, and forgets it after a second one", async () => {
		const { LazyCommandPalette, isOpen } = await setup();
		render(<LazyCommandPalette />);
		pressShortcut();
		expect(isOpen()).toBe(true);
		pressShortcut();
		expect(isOpen()).toBe(false);
	});

	it("does not wait for the next person after it leaves the page", async () => {
		const { LazyCommandPalette, isOpen } = await setup();
		const { unmount } = render(<LazyCommandPalette />);
		pressShortcut();
		unmount();
		expect(isOpen()).toBe(false);
	});

	it("opens when the code arrives after a shortcut", async () => {
		const { LazyCommandPalette, code } = await setup();
		const { findByText } = render(<LazyCommandPalette />);
		pressShortcut();
		code.resolve(palette);
		expect(await findByText("Palette open")).toBeTruthy();
	});

	it("shows a message on each shortcut after the code failed to load", async () => {
		const { LazyCommandPalette, code, isOpen } = await setup();
		render(<LazyCommandPalette />);
		pressShortcut();
		await act(async () => code.reject(new Error("offline")));
		await vi.waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
		expect(isOpen()).toBe(false);
		await act(async () => pressShortcut());
		expect(toastError).toHaveBeenCalledTimes(2);
		expect(isOpen()).toBe(false);
	});

	it("keeps the page when the palette throws", async () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		const { LazyCommandPalette, code } = await setup();
		const { getByText } = render(
			<>
				<LazyCommandPalette />
				<p>The page</p>
			</>,
		);
		pressShortcut();
		await act(async () =>
			code.resolve({
				CommandPalette: () => {
					throw new Error("broken");
				},
			}),
		);
		await vi.waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
		expect(getByText("The page")).toBeTruthy();
	});
});

it("does not make React hold the content of the page", async () => {
	const { LazyCommandPalette } = await setup();
	// `act` turns the hold off, so this test renders without it.
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
	const settle = async () => {
		for (let turn = 0; turn < 30; turn++)
			await new Promise((resolve) => setImmediate(resolve));
	};
	const page = deferred<string>();
	const Page = () => use(page.promise);
	const tree = (withPalette: boolean) => (
		<>
			{withPalette && <LazyCommandPalette />}
			<Suspense>
				<Page />
			</Suspense>
		</>
	);
	const container = document.createElement("div");
	const root = createRoot(container);
	const start = performance.now();
	const clock = vi.spyOn(performance, "now").mockReturnValue(start);
	root.render(tree(false));
	await settle();
	// The hold of the page's own fallback is over when the palette arrives.
	clock.mockReturnValue(start + 1_000);
	root.render(tree(true));
	await settle();
	page.resolve("The page");
	await settle();
	expect(container.textContent).toBe("The page");
	root.unmount();
	vi.unstubAllGlobals();
});

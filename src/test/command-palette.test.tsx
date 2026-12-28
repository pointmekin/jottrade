// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { openPalette, stubListLayout } from "./find-panel-fixture";

const mocks = vi.hoisted(() => ({
	navigate: vi.fn(),
	setTheme: vi.fn(),
	session: { user: { id: "u1" } } as object | null,
}));
vi.mock("@tanstack/react-router", () => ({
	useNavigate: () => mocks.navigate,
}));
vi.mock("@/components/theme-provider", () => ({
	useTheme: () => ({ setTheme: mocks.setTheme }),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: mocks.session }) },
}));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ activeAccount: undefined, isLoading: false }),
}));
vi.mock("@/server/setupActions", () => ({ getServerSetup: vi.fn() }));
vi.mock("@/server/findActions", () => ({ findTrades: vi.fn() }));
vi.mock("@/server/commandIntentActions", () => ({
	extractCommandIntent: vi.fn(),
}));
vi.mock("@/components/command-palette/command-preview", () => ({
	CommandPreview: () => <div>Review before saving</div>,
}));
beforeAll(stubListLayout);
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	mocks.session = { user: { id: "u1" } };
});
describe("palette keyboard flow", () => {
	it.each(["ctrlKey", "metaKey"])(
		"opens with %s+K and navigates on Enter",
		async (modifier) => {
			openPalette(undefined, { [modifier]: true });
			const input = screen.getByRole("combobox");
			fireEvent.change(input, { target: { value: "journal" } });
			await waitFor(() =>
				expect(screen.getByRole("option").getAttribute("aria-selected")).toBe(
					"true",
				),
			);
			fireEvent.keyDown(input, { key: "Enter", keyCode: 13 });
			await waitFor(() =>
				expect(mocks.navigate).toHaveBeenCalledWith({ to: "/trades" }),
			);
		},
	);
	it("supports arrow selection", async () => {
		openPalette();
		const input = screen.getByRole("combobox");
		await waitFor(() =>
			expect(
				screen
					.getByRole("option", { name: /Home/ })
					.getAttribute("aria-selected"),
			).toBe("true"),
		);
		fireEvent.keyDown(input, { key: "ArrowDown" });
		fireEvent.keyDown(input, { key: "Enter", keyCode: 13 });
		expect(mocks.navigate).toHaveBeenCalledWith({ to: "/trades" });
	});
	it("changes theme and requires a separate preview for writes", async () => {
		openPalette();
		fireEvent.change(screen.getByRole("combobox"), {
			target: { value: "dark mode" },
		});
		fireEvent.click(screen.getByRole("option", { name: "Dark mode" }));
		expect(mocks.setTheme).toHaveBeenCalledWith("dark");
		fireEvent.keyDown(document, { key: "k", ctrlKey: true });
		fireEvent.change(screen.getByRole("combobox"), {
			target: { value: "short gold" },
		});
		fireEvent.click(screen.getByRole("option", { name: /Log short XAUUSDM/ }));
		expect(screen.getByText("Review before saving")).toBeTruthy();
	});
	it("does not open without a session", () => {
		mocks.session = null;
		openPalette();
		expect(screen.queryByRole("dialog")).toBeNull();
	});
});

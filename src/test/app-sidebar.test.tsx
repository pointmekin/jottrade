// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppSidebar } from "@/components/app-sidebar";
import { useCommandPaletteStore } from "@/lib/command-palette-store";
import { navItems } from "@/lib/nav-items";
import { withUse } from "./accounts-mock";

const navigate = vi.fn();
const page = vi.hoisted(() => ({ pathname: "/home", search: {} }));

type MockLinkProps = ComponentProps<"a"> & { to: string };

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, onClick, to, ...props }: MockLinkProps) => (
		<a
			{...props}
			href={to}
			onClick={(event) => {
				onClick?.(event);
				if (
					!event.defaultPrevented &&
					event.button === 0 &&
					!(event.metaKey || event.altKey || event.ctrlKey || event.shiftKey)
				) {
					event.preventDefault();
					navigate({ to });
				}
			}}
		>
			{children}
		</a>
	),
	useLocation: () => page,
	useRouter: () => ({ navigate }),
}));

vi.mock("@/lib/auth-client", () => ({
	authClient: {
		useSession: () => ({ data: null, isPending: true }),
		signOut: vi.fn(),
	},
}));

vi.mock("@/server/portfolioActions", () => ({
	createAccount: vi.fn(),
	updateAccount: vi.fn(),
	deleteAccount: vi.fn(),
}));
const state = vi.hoisted(() => ({ setActiveAccount: vi.fn() }));

const mockAccounts = vi.hoisted(() => [
	{
		id: 1,
		name: "Main account",
		description: null,
		kind: "REAL",
		currency: "USD",
		isDefault: true,
		tradeCount: 3,
		balance: 9840.5,
	},
	{
		id: 2,
		name: "Exness Live",
		description: "Primary funded account",
		kind: "REAL",
		currency: "USD",
		isDefault: false,
		tradeCount: 41,
		balance: 14034.92,
	},
	{
		id: 3,
		name: "Exness Demo",
		description: null,
		kind: "DEMO",
		currency: "USD",
		isDefault: false,
		tradeCount: 0,
		balance: 0,
	},
]);

vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		...withUse({ accounts: mockAccounts, activeAccount: mockAccounts[0] }),
		setActiveAccount: state.setActiveAccount,
		clearActiveAccount: vi.fn(),
		isLoading: false,
		isError: false,
	}),
}));

const queue = vi.hoisted(() => ({ total: 2 }));
vi.mock("@/hooks/use-review-queue", () => ({
	useReviewQueueCount: () => ({ data: queue.total }),
}));
vi.mock("@/hooks/use-account-warnings", () => ({
	useAccountWarnings: () => new Map(),
}));

vi.mock("@/components/ui/sidebar", () => ({
	Sidebar: ({ children }: { children: ReactNode }) => <aside>{children}</aside>,
	SidebarContent: ({ children }: { children: ReactNode }) => (
		<div>{children}</div>
	),
	SidebarFooter: ({ children }: { children: ReactNode }) => (
		<footer>{children}</footer>
	),
	SidebarMenu: ({ children }: { children: ReactNode }) => <ul>{children}</ul>,
	SidebarMenuButton: ({
		asChild: _asChild,
		isActive: _isActive,
		tooltip: _tooltip,
		children,
		...props
	}: ComponentProps<"button"> & {
		asChild?: boolean;
		isActive?: boolean;
		tooltip?: string;
	}) => (
		<button type="button" {...props}>
			{children}
		</button>
	),
	SidebarMenuItem: ({ children }: { children: ReactNode }) => (
		<li>{children}</li>
	),
	useSidebar: () => ({ state: "expanded", toggleSidebar: vi.fn() }),
}));

function primaryMouseEvent() {
	return { button: 0, detail: 1 };
}

function renderSidebar() {
	const queryClient = new QueryClient({
		defaultOptions: { mutations: { retry: false }, queries: { retry: false } },
	});
	return render(<AppSidebar />, {
		wrapper: ({ children }: { children: ReactNode }) => (
			<QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
		),
	});
}

afterEach(() => {
	vi.clearAllMocks();
});

describe("AppSidebar navigation", () => {
	it("navigates each sidebar link once on primary mouse-down", () => {
		renderSidebar();

		for (const item of navItems) {
			const link = screen.getByRole("link", {
				name: new RegExp(`^${item.title}`),
			});
			expect(link.getAttribute("href")).toBe(item.url);

			fireEvent.mouseDown(link, primaryMouseEvent());
			expect(navigate).toHaveBeenLastCalledWith({ to: item.url });
			expect(navigate).toHaveBeenCalledTimes(1);

			fireEvent.click(link, primaryMouseEvent());
			expect(navigate).toHaveBeenCalledTimes(1);
			navigate.mockClear();
		}
	});

	it("leaves modified and non-primary mouse interactions to the link", () => {
		renderSidebar();
		const link = screen.getByRole("link", { name: "Trades" });

		fireEvent.mouseDown(link, { button: 0, ctrlKey: true });
		fireEvent.click(link, { button: 0, ctrlKey: true, detail: 1 });
		fireEvent.mouseDown(link, { button: 1 });

		expect(navigate).not.toHaveBeenCalled();
		expect(link.getAttribute("href")).toBe("/trades");
	});

	it("keeps keyboard link activation working", () => {
		renderSidebar();
		const link = screen.getByRole("link", { name: "Trades" });

		fireEvent.click(link, { button: 0, detail: 0 });

		expect(navigate).toHaveBeenCalledOnce();
		expect(navigate).toHaveBeenCalledWith({ to: "/trades" });
	});

	it("offers Catch up while trades wait, without a number, and nothing when none do", () => {
		const { unmount } = renderSidebar();
		expect(
			screen.getByRole("link", { name: "Catch up" }).getAttribute("href"),
		).toBe("/reviews/catch-up");
		expect(screen.getByRole("link", { name: "Reviews" })).toBeTruthy();
		unmount();

		queue.total = 0;
		renderSidebar();
		expect(screen.queryByRole("link", { name: "Catch up" })).toBeNull();
		queue.total = 2;
	});

	it("does not offer a new round inside a round", () => {
		page.pathname = "/reviews/catch-up";
		renderSidebar();
		expect(screen.queryByRole("link", { name: "Catch up" })).toBeNull();
		page.pathname = "/home";
	});

	it("opens Find or ask", () => {
		renderSidebar();
		fireEvent.click(screen.getByRole("button", { name: "Find or ask" }));
		expect(useCommandPaletteStore.getState().isOpen).toBe(true);
	});

	it("switches the active account from the switcher menu", async () => {
		renderSidebar();

		const trigger = screen.getByRole("button", { name: /Main account/ });
		fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false });
		fireEvent.click(trigger);

		const demoItem = await screen.findByRole("menuitem", {
			name: /Exness Demo/,
		});
		fireEvent.click(demoItem);

		await waitFor(() => expect(state.setActiveAccount).toHaveBeenCalledWith(3));
	});
});

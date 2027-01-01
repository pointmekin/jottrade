// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	CatchUpEntry,
	CatchUpLine,
} from "@/components/catch-up/catch-up-entry";
import { CATCH_UP } from "@/lib/catch-up";
import { useCatchUpDevice, useCatchUpStore } from "@/lib/catch-up-store";
import { getCatchUpNext } from "@/server/catchUpActions";
import { getReviewQueueCount } from "@/server/reviewQueueActions";
import { withUse } from "./accounts-mock";
import { setLocation } from "./router-mock";

const usd = [{ id: 7 }, { id: 8 }];
const euro = { id: 9 };
const screenOf = vi.hoisted(() => ({ isGroup: false }));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () =>
		withUse(
			screenOf.isGroup
				? {
						accounts: [...usd, euro],
						group: { accounts: usd },
						scopeId: { currency: "USD", ids: [7, 8] },
					}
				: { accounts: usd, activeAccount: usd[0], scopeId: 7 },
		),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "user-1" } } }) },
}));
vi.mock("@/server/reviewQueueActions", () => ({
	getReviewQueue: vi.fn(),
	getReviewQueueCount: vi.fn(),
}));
vi.mock("@/server/catchUpActions", () => ({
	getCatchUpNext: vi.fn(async () => [{ id: 1, netPnl: "-12.5" }]),
	getCatchUpRound: vi.fn(),
	getCatchUpCard: vi.fn(),
	getCatchUpEnd: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

function setup(child: ReactNode, waiting: number) {
	vi.mocked(getReviewQueueCount).mockResolvedValue(waiting);
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>{child}</QueryClientProvider>,
	);
}

beforeEach(() => {
	screenOf.isGroup = false;
	setLocation("/home");
	useCatchUpDevice.setState({ later: {} });
	useCatchUpStore.setState({ rounds: {}, startedFrom: { to: "/reviews" } });
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("the entries of Catch up", () => {
	it("offers one round of a large backlog, and says how many wait on Reviews only", async () => {
		const { unmount } = setup(<CatchUpEntry />, 508);
		const entry = await screen.findByRole("link", {
			name: /^Catch up on 10 trades/,
		});
		expect(entry.textContent).toContain("508 wait in all.");
		unmount();

		setup(<CatchUpLine />, 508);
		const line = await screen.findByRole("link", {
			name: /^Catch up on 10 trades/,
		});
		expect(line.textContent).not.toContain("508");
	});

	it("does not repeat a number that fits in one round", async () => {
		const { unmount } = setup(<CatchUpEntry />, 10);
		const ten = await screen.findByRole("link", {
			name: /^Catch up on 10 trades/,
		});
		expect(ten.textContent).not.toContain("in all");
		unmount();

		setup(<CatchUpEntry />, 1);
		const one = await screen.findByRole("link", {
			name: /^Catch up on 1 trade(?!s)/,
		});
		expect(one.textContent).not.toMatch(/One at a time|in all|Stop when/);
	});

	it("shows nothing when nothing waits", async () => {
		const { container } = setup(
			<>
				<CatchUpEntry />
				<CatchUpLine />
			</>,
			0,
		);
		await vi.waitFor(() => expect(getReviewQueueCount).toHaveBeenCalled());
		await Promise.resolve();
		expect(container.textContent).toBe("");
	});

	it("reads the next trades again after one is kept for later", async () => {
		setup(<CatchUpLine />, 3);
		await vi.waitFor(() => expect(getCatchUpNext).toHaveBeenCalledOnce());
		useCatchUpDevice.getState().keepForLater("user-1:7", 1);
		await vi.waitFor(() => expect(getCatchUpNext).toHaveBeenCalledTimes(2));
		expect(vi.mocked(getCatchUpNext).mock.calls[1][0]).toMatchObject({
			data: { later: [1] },
		});
	});

	it("starts a new round, and the cross goes back to the page with its search", async () => {
		setLocation("/home", { period: "all" });
		setup(<CatchUpLine />, 3);
		fireEvent.click(await screen.findByRole("link"));
		const { rounds, startedFrom } = useCatchUpStore.getState();
		expect(rounds["user-1:7"].id).toBe(1);
		expect(startedFrom).toEqual({ to: "/home", search: { period: "all" } });
	});

	it("does not send the cross to a trade that a card opened", async () => {
		setLocation("/trades/4", { from: CATCH_UP });
		setup(<CatchUpLine />, 3);
		fireEvent.click(await screen.findByRole("link"));
		expect(useCatchUpStore.getState().startedFrom).toEqual({ to: "/reviews" });
	});

	it("asks for one account when several are shown, and starts each one that the page offers again", async () => {
		screenOf.isGroup = true;
		setup(<CatchUpLine />, 5);
		const link = await screen.findByRole("link", {
			name: /^Catch up on your trades/,
		});
		expect(link.textContent).toContain("Choose one account to start.");
		expect(vi.mocked(getReviewQueueCount).mock.calls[0][0]).toEqual({
			data: { portfolioId: { currency: "USD", ids: [7, 8] } },
		});
		fireEvent.click(link);
		const { rounds } = useCatchUpStore.getState();
		for (const id of [7, 8, 9]) expect(rounds[`user-1:${id}`].id).toBe(1);
	});
});

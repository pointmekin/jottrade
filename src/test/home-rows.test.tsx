// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FocusRow } from "@/components/home/focus-row";
import { ScopeNotice } from "@/components/home/scope-notice";
import { TodayRow } from "@/components/home/today-row";
import { ViolationList } from "@/components/insights/rule-violations";
import type { HomeSummary } from "@/hooks/use-home";
import type { HomeToday } from "@/lib/home-today";
import type { RuleViolation } from "@/lib/risk-rule-compliance";
import { RiskRuleKind, RuleOutcome } from "@/lib/risk-rule-evaluation";
import { RULES_DISCLAIMER } from "@/lib/risk-rules";
import type { RuleToday } from "@/lib/rule-today";
import { getHomeToday, getReviewFocus } from "@/server/homeActions";
import { answerReviewPromise } from "@/server/reviewActions";
import { getReviewQueueCount } from "@/server/reviewQueueActions";

const account = { id: 7, name: "Prop Challenge", currency: "USD" };
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		accounts: [account],
		activeAccount: account,
		scopeId: account.id,
	}),
}));
vi.mock("@/server/homeActions", () => ({
	getHomeToday: vi.fn(),
	getHomeTrades: vi.fn(),
	getOpenPositions: vi.fn(),
	getReviewFocus: vi.fn(),
}));
vi.mock("@/server/reviewQueueActions", () => ({
	getReviewQueue: vi.fn(),
	getReviewQueueCount: vi.fn(async () => 0),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "user-1" } } }) },
}));
vi.mock("@/server/reviewActions", () => ({ answerReviewPromise: vi.fn() }));
vi.mock("@/server/getAnalytics", () => ({ getAnalytics: vi.fn() }));
vi.mock("@/server/getInsights", () => ({ getHabitInsights: vi.fn() }));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

function setup(child: ReactNode) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>{child}</QueryClientProvider>,
	);
}

const loss = {
	kind: RiskRuleKind.DailyLoss,
	outcome: RuleOutcome.Pass,
	limit: 500,
	actual: 320,
	reason: null,
	until: null,
};

const rules: RuleToday = {
	version: 3,
	timezone: "America/New_York",
	dayEndsAt: 0,
	dayKey: "2026-10-09",
	dailyLoss: loss,
	trades: { limit: 3, entered: 2 },
	cooldown: null,
};

const today = (patch: Partial<HomeToday> = {}): HomeToday => ({
	dayKey: "2026-10-09",
	timezone: "America/New_York",
	dayEndsAt: 0,
	closed: { result: -320, missingCount: 0 },
	open: { result: 80, count: 1, pricedCount: 1, readAt: null },
	rules,
	savedRules: null,
	overall: null,
	...patch,
});

const violation = (patch: Partial<RuleViolation>): RuleViolation => ({
	kind: RiskRuleKind.DailyTradeCount,
	at: "2026-10-09T15:00:00.000Z",
	dayKey: "2026-10-09",
	tradeId: null,
	version: 2,
	timezone: "America/New_York",
	dayEndsAt: 0,
	limit: 3,
	actual: 4,
	sourceTradeIds: [41],
	imported: false,
	...patch,
});

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("TodayRow", () => {
	const row = () => screen.findByRole("region", { name: "Today" });

	it("offers the trades without a review in one line, and nothing when none waits", async () => {
		vi.mocked(getHomeToday).mockResolvedValue(today());
		const { unmount } = setup(<TodayRow />);
		await row();
		await screen.findByText(/240\.00/);
		expect(screen.queryByRole("link", { name: /to catch up on/ })).toBeNull();
		unmount();

		vi.mocked(getReviewQueueCount).mockResolvedValueOnce(5);
		setup(<TodayRow />);
		expect(
			(
				await screen.findByRole("link", { name: "5 trades to catch up on" })
			).getAttribute("href"),
		).toBe("/reviews/catch-up");
	});

	it("adds the open result, and says what is left and what it counts", async () => {
		vi.mocked(getHomeToday).mockResolvedValue(today());
		setup(<TodayRow />);

		expect(await screen.findByText("-$240.00")).toBeTruthy();
		expect((await row()).textContent).toContain(
			"$180.00 left before your daily limit.",
		);
		expect(document.body.textContent).not.toContain(RULES_DISCLAIMER);
		fireEvent.click(screen.getByRole("button", { name: /^Today/ }));
		expect((await screen.findByRole("tooltip")).textContent).toContain(
			`What is left counts closed trades only. ${RULES_DISCLAIMER}`,
		);
	});

	it("says that the room is unknown, not a number, when a closed trade has no result", async () => {
		vi.mocked(getHomeToday).mockResolvedValue(
			today({
				rules: {
					...rules,
					dailyLoss: {
						...loss,
						outcome: RuleOutcome.Unknown,
						reason: "1 closed trade today has no P&L",
					},
				},
			}),
		);
		setup(<TodayRow />);
		await screen.findByText(/Your room left today is unknown\./);
		expect((await row()).textContent).not.toContain("left before");
	});

	it("offers Set rules and no limit with no rules", async () => {
		vi.mocked(getHomeToday).mockResolvedValue(today({ rules: null }));
		setup(<TodayRow />);

		const link = await screen.findByRole("link", { name: "Set rules" });
		expect(link.getAttribute("href")).toBe("/settings/rules");
		expect((await row()).textContent).not.toMatch(/left (today|before)/);
		expect(document.body.textContent).not.toContain(RULES_DISCLAIMER);
	});

	it("shows an error with Try again, not $0", async () => {
		vi.mocked(getHomeToday).mockRejectedValueOnce(new Error("down"));
		setup(<TodayRow />);

		const alert = await screen.findByRole("alert");
		expect(document.body.textContent).not.toContain("$0");
		vi.mocked(getHomeToday).mockResolvedValue(today());
		fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
		expect(await screen.findByText("-$240.00")).toBeTruthy();
	});
});

describe("FocusRow", () => {
	const focus = {
		reviewId: 12,
		text: "Wait for the close.",
		kept: null,
		isComplete: false,
	};

	it("saves Kept it to the review of the promise, and Undo clears it", async () => {
		vi.mocked(answerReviewPromise).mockResolvedValue({} as never);
		vi.mocked(getReviewFocus).mockResolvedValueOnce(focus);
		setup(<FocusRow />);
		vi.mocked(getReviewFocus).mockResolvedValueOnce({ ...focus, kept: true });
		fireEvent.click(await screen.findByRole("button", { name: "Kept it" }));
		expect(await screen.findByText("Kept today")).toBeTruthy();
		await vi.waitFor(() =>
			expect(
				screen
					.getByRole("button", { name: "Undo" })
					.getAttribute("aria-disabled"),
			).toBe("false"),
		);
		vi.mocked(getReviewFocus).mockResolvedValue(focus);
		fireEvent.click(screen.getByRole("button", { name: "Undo" }));
		expect(await screen.findByRole("button", { name: "Kept it" })).toBeTruthy();
		expect(
			vi.mocked(answerReviewPromise).mock.calls.map(([call]) => call?.data),
		).toEqual([
			{ portfolioId: 7, promiseReviewId: 12, kept: true },
			{ portfolioId: 7, promiseReviewId: 12, kept: null },
		]);
	});

	it("shows an answer that was not saved as an error", async () => {
		vi.mocked(getReviewFocus).mockResolvedValue(focus);
		vi.mocked(answerReviewPromise).mockRejectedValue(new Error("down"));
		setup(<FocusRow />);
		fireEvent.click(await screen.findByRole("button", { name: "Not today" }));
		expect((await screen.findByRole("alert")).textContent).toContain(
			"The answer was not saved.",
		);
		expect(screen.getByRole("button", { name: "Not today" })).toBeTruthy();
	});

	it("keeps the answer of a finished review", async () => {
		vi.mocked(getReviewFocus).mockResolvedValue({
			...focus,
			kept: false,
			isComplete: true,
		});
		setup(<FocusRow />);
		expect(await screen.findByText(/^Not today\./)).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("shows nothing without a promise", async () => {
		vi.mocked(getReviewFocus).mockResolvedValue(null);
		const { container } = setup(<FocusRow />);
		await vi.waitFor(() => expect(getReviewFocus).toHaveBeenCalled());
		await vi.waitFor(() => expect(container.innerHTML).toBe(""));
	});
});

describe("ViolationList", () => {
	it("links each violation to its trades", () => {
		setup(
			<ViolationList
				violations={[
					violation({
						kind: RiskRuleKind.DailyLoss,
						limit: 500,
						actual: 550,
						sourceTradeIds: [51, 52],
						imported: true,
					}),
					violation({}),
				]}
			/>,
		);
		const [daily, count] = within(
			screen.getByRole("list", { name: "Rule violations" }),
		).getAllByRole("listitem");
		expect(daily.textContent).toContain("Daily loss: $550.00 of $500.00");
		expect(within(daily).getByText("Imported")).toBeTruthy();
		expect(
			within(daily)
				.getAllByRole("link")
				.map((link) => link.getAttribute("href")),
		).toEqual([
			"/trades/51",
			"/trades/52",
			"/trades?status=CLOSED&period=custom&dateFrom=2026-10-09T04%3A00%3A00.000Z&dateTo=2026-10-10T03%3A59%3A59.999Z",
		]);
		expect(count.textContent).toContain("Trades per day: 4 of 3");
		expect(count.textContent).toContain("Fri 9 Oct · Rules v2");
		expect(within(count).getByRole("link").getAttribute("href")).toBe(
			"/trades/41",
		);
	});

	it("shows 20 violations, then more on Show more", () => {
		setup(
			<ViolationList
				violations={Array.from({ length: 25 }, (_, index) =>
					violation({
						kind: RiskRuleKind.TradeRiskAmount,
						tradeId: index + 1,
						sourceTradeIds: [index + 1],
					}),
				)}
			/>,
		);
		const list = screen.getByRole("list", { name: "Rule violations" });
		expect(within(list).getAllByRole("listitem")).toHaveLength(20);
		fireEvent.click(screen.getByRole("button", { name: "Show more" }));
		expect(within(list).getAllByRole("listitem")).toHaveLength(25);
		expect(screen.queryByRole("button", { name: "Show more" })).toBeNull();
	});

	it("says when there are no violations", () => {
		setup(<ViolationList violations={[]} />);
		expect(screen.getByText("No violations in this period.")).toBeTruthy();
	});
});

describe("an account with only open trades", () => {
	const summary = {
		scope: { isFiltered: false, excludedAdjustments: 0 },
		stats: { totalTrades: 0 },
	} as HomeSummary;

	it.each([
		[true, "No closed trades yet", 0],
		[false, "No closed trades in this period", 1],
	])(
		"offers all time only for a shorter period (all time: %s)",
		(isAllTime, title, buttons) => {
			setup(
				<ScopeNotice
					summary={summary}
					isAllTime={isAllTime}
					onClear={vi.fn()}
				/>,
			);
			expect(screen.getByRole("heading").textContent).toBe(title);
			expect(screen.queryAllByRole("button")).toHaveLength(buttons);
		},
	);
});

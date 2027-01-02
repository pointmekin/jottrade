// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BarTable } from "@/components/insights/bar-table";
import { Breakdown } from "@/components/insights/breakdown";
import { HabitsTable } from "@/components/insights/habits-table";
import { RuleDays } from "@/components/insights/rule-days";
import { SessionHeatmap } from "@/components/insights/session-heatmap";
import { SkipHabits } from "@/components/insights/skip-habits";
import { SpreadChart } from "@/components/insights/spread-chart";
import { type FormatMoney, formatMoney } from "@/lib/currency";
import { spreadOfR, summarizeInsight } from "@/lib/insight-groups";
import { ChartGroup, drillDownSearch } from "@/lib/journal-search";
import { RuleOutcome } from "@/lib/risk-rule-evaluation";
import { DEFAULT_SESSIONS, DefaultSession } from "@/lib/trading-session";
import type { HabitInsights, PerformanceInsights } from "@/server/getInsights";
import { setSearch } from "./router-mock";
import { counted } from "./trade-fixtures";

vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => ({}) }));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/components/dashboard/add-to-review-button", () => ({
	AddToReviewButton: ({ text }: { text: (format: FormatMoney) => string }) => (
		<button type="button">{text(formatMoney)}</button>
	),
}));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

const row = (key: string, name: string, pnls: number[]) =>
	summarizeInsight(
		key,
		name,
		pnls.map((netPnl) => ({ ...counted(netPnl), r: netPnl / 10 })),
	);
const many = (count: number, netPnl: number) =>
	Array<number>(count).fill(netPnl);

beforeEach(() => setSearch({ period: "all" }));

describe("BarTable", () => {
	it("links a row to its closed trades in the same period, and marks a small group", () => {
		render(
			<BarTable
				label="Result by side"
				groupHead="Side"
				rows={[
					row("LONG", "Long", many(20, 5)),
					row("SHORT", "Short", [10, -10]),
				]}
				searchOf={(key) => drillDownSearch(ChartGroup.Side, key)}
			/>,
		);
		const long = screen.getByRole("row", { name: /^Open 20 trades: Long/ });
		expect(within(long).getByRole("link").getAttribute("href")).toBe(
			"/trades?period=all&status=CLOSED&side=LONG",
		);
		expect(within(long).queryByText("Few trades")).toBeNull();
		expect(within(long).getByText("+0.50R")).toBeTruthy();
		expect(
			within(
				screen.getByRole("row", { name: /^Open 2 trades: Short/ }),
			).getByText("Few trades"),
		).toBeTruthy();
		expect(
			screen.getByText("Few trades: a hollow bar has fewer than 20."),
		).toBeTruthy();
	});

	it("says it one time, without a mark, when every row has few trades", () => {
		const { container } = render(
			<BarTable
				label="Result by side"
				groupHead="Side"
				rows={[row("LONG", "Long", [5]), row("SHORT", "Short", [-10])]}
				searchOf={() => null}
			/>,
		);
		expect(
			screen.getAllByText("Few trades: every row has fewer than 20."),
		).toHaveLength(1);
		expect(container.querySelector(".bg-success-wash")).toBeNull();
	});

	it("gives a gain and a loss their colour, and a hollow bar to a small group", () => {
		const { container } = render(
			<BarTable
				label="Result by side"
				groupHead="Side"
				rows={[row("LONG", "Long", many(20, 5)), row("SHORT", "Short", [-10])]}
				searchOf={() => null}
			/>,
		);
		expect(container.querySelector(".bg-success")).toBeTruthy();
		expect(container.querySelector(".bg-destructive-wash")).toBeTruthy();
	});

	it("leaves out the link when no filter has the trades, and R when the source has none", () => {
		const tag = { ...row("1", "News", [5]), avgR: undefined };
		render(
			<BarTable
				label="Result by tag"
				groupHead="Tag"
				rows={[tag]}
				searchOf={() => null}
			/>,
		);
		expect(screen.getByText("News")).toBeTruthy();
		expect(screen.queryByRole("link")).toBeNull();
		expect(screen.queryByText("Average R")).toBeNull();
	});
});

describe("Breakdown", () => {
	it("changes the group, and shows ten rows first", () => {
		const symbols = Array.from({ length: 12 }, (_, i) =>
			row(`S${i}`, `S${i}`, [i]),
		);
		const data = {
			byStrategy: [row("none", "No strategy", [5])],
			bySymbol: symbols,
			bySession: [row(DefaultSession.Asia, "Asia", [5])],
			sessions: DEFAULT_SESSIONS,
		} as unknown as PerformanceInsights;
		render(<Breakdown data={data} />);
		expect(
			screen
				.getByRole("link", { name: "Open 1 trade: No strategy" })
				.getAttribute("href"),
		).toContain("setupId=none");
		fireEvent.click(screen.getByRole("radio", { name: "Symbol" }));
		expect(screen.getAllByRole("link")).toHaveLength(10);
		fireEvent.click(screen.getByRole("button", { name: "Show all 12" }));
		expect(screen.getAllByRole("link")).toHaveLength(12);
		fireEvent.click(screen.getByRole("radio", { name: "Session" }));
		expect(
			screen.getByRole("link", { name: /^Open/ }).getAttribute("href"),
		).toContain("session=ASIA");
		expect(screen.getByText(/London 08:00 to 12:00 in London/)).toBeTruthy();
		expect(
			screen
				.getByRole("link", { name: "Change sessions" })
				.getAttribute("href"),
		).toBe("/settings/sessions");
	});
});

describe("average R by session and weekday", () => {
	it("opens the trades of a cell, and shows the weekend only when it is used", () => {
		const cell = { session: DefaultSession.London, weekday: 3, count: 4 };
		const { rerender } = render(
			<SessionHeatmap
				cells={[{ ...cell, avgR: 0.5 }]}
				sessions={DEFAULT_SESSIONS}
				withR={3}
				closedTrades={4}
			/>,
		);
		expect(
			screen
				.getByRole("link", {
					name: "Open 4 trades: Wednesday London, average +0.5R",
				})
				.getAttribute("href"),
		).toBe("/trades?period=all&status=CLOSED&session=LONDON&weekday=3");
		expect(screen.getByText(/3 of 4 closed trades have an R/)).toBeTruthy();
		expect(screen.getByText(/^Few trades:/)).toBeTruthy();
		expect(screen.queryByTitle("Sunday")).toBeNull();
		rerender(
			<SessionHeatmap
				cells={[{ ...cell, weekday: 0, avgR: null }]}
				sessions={DEFAULT_SESSIONS}
				withR={1}
				closedTrades={4}
			/>,
		);
		expect(screen.getByTitle("Sunday")).toBeTruthy();
		expect(screen.getByRole("link", { name: /R not known$/ })).toBeTruthy();
	});

	it("says why there is no R", () => {
		render(
			<SessionHeatmap
				cells={[]}
				sessions={DEFAULT_SESSIONS}
				withR={0}
				closedTrades={4}
			/>,
		);
		render(<SpreadChart bars={spreadOfR([])} closedTrades={4} />);
		expect(screen.getAllByText(/^No closed trade here has an R/)).toHaveLength(
			2,
		);
	});
});

describe("Habits", () => {
	const chased = "mistake:Chased";
	const revenge = "mistake:Revenge Trading";
	const data = (patch: Partial<HabitInsights> = {}) =>
		({
			closedTrades: 40,
			withMistake: 12,
			usualRisk: 100,
			habits: [
				{ ...row(chased, "Chased", many(6, -20)), othersAvg: 10 },
				{ ...row(revenge, "Revenge trading", many(5, -10)), othersAvg: 10 },
				{
					...row("no-strategy", "No strategy", many(24, -99)),
					othersAvg: null,
				},
			],
			trades: [
				...Array.from({ length: 5 }, () => ({
					day: "2026-03-02",
					netPnl: -20,
					habits: [chased],
				})),
				{ day: "2026-03-02", netPnl: -20, habits: [chased, revenge] },
				{ day: "2026-03-03", netPnl: 200, habits: [] },
			],
			...patch,
		}) as HabitInsights;

	it("counts a trade with two chosen habits once, as a best case", () => {
		render(<SkipHabits data={data()} />);
		expect(screen.getByText(/^Without these 6 trades/).textContent).toBe(
			"Without these 6 trades: +$200.00",
		);
		expect(screen.getByRole("slider").getAttribute("aria-valuetext")).toMatch(
			/Without them: \$200\.00$/,
		);
		expect(
			screen.getByText(
				"$120.00 better than your result. A best case, chosen after the fact.",
			),
		).toBeTruthy();
		expect(screen.queryByRole("button", { name: "No strategy" })).toBeNull();

		fireEvent.click(screen.getByRole("button", { name: "Revenge trading" }));
		expect(screen.getByText(/^Without these 6 trades/)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Chased" }));
		expect(screen.getByText(/^Without this 1 trade/)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Revenge trading" }));
		expect(screen.getByText(/^Choose a habit/)).toBeTruthy();
	});

	it("says how many trades have a mistake, and offers a rule or a review", () => {
		render(<HabitsTable data={data()} />);
		expect(
			screen.getByText("12 of 40 closed trades have a mistake set."),
		).toBeTruthy();
		expect(
			screen
				.getByRole("link", { name: "Make it a rule: Revenge trading" })
				.getAttribute("href"),
		).toBe("/settings/rules?afterLosses=1&minutes=30");
		expect(
			screen.getAllByRole("button").map((button) => button.textContent),
		).toEqual(["Chased: 6 trades, average -2.00R, result -$120.00."]);
		const quiet = screen.getByRole("row", { name: /No strategy/ });
		expect(within(quiet).queryByText("Few trades")).toBeNull();
	});

	it("offers nothing to skip when no habit stands out", () => {
		const habits = data().habits.map((each) => ({ ...each, othersAvg: null }));
		const { container } = render(<SkipHabits data={data({ habits })} />);
		expect(container.innerHTML).toBe("");
		render(<HabitsTable data={data({ habits })} />);
		expect(
			screen.getByText(/None of them lost clearly more than your other trades/),
		).toBeTruthy();
	});

	it("explains an account with no mistakes", () => {
		render(<HabitsTable data={data({ habits: [], withMistake: 0 })} />);
		expect(screen.getByText(/^No mistakes here/)).toBeTruthy();
	});
});

describe("RuleDays", () => {
	it("never counts a day that was not checked in full as kept", () => {
		render(
			<RuleDays
				days={[
					{ dayKey: "2026-03-02", outcome: RuleOutcome.Pass },
					{ dayKey: "2026-03-03", outcome: RuleOutcome.Violated },
					{ dayKey: "2026-03-04", outcome: RuleOutcome.Unknown },
				]}
			/>,
		);
		expect(
			screen.getByRole("heading", { name: "1 of 3 days kept every rule" }),
		).toBeTruthy();
		expect(
			screen.getByText("1 day could not be checked in full."),
		).toBeTruthy();
	});
});

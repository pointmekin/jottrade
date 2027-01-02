// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	TradeRuleCheck,
	TradeRules,
} from "@/components/journal/trade-rule-check";
import {
	RiskRuleKind,
	RuleOutcome,
	type StoredRuleCheck,
} from "@/lib/risk-rule-evaluation";
import type { Trade } from "@/lib/trade";
import { RiskCaptureSource } from "@/lib/trade-risk-schema";

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children }: { children: ReactNode }) => <a href="/">{children}</a>,
}));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/server/riskRuleActions", () => ({
	getTradeRuleCheckNow: async () => null,
}));

const check: StoredRuleCheck = {
	v: 1,
	version: 3,
	timezone: "America/New_York",
	dayKey: "2026-10-09",
	evaluatedAt: "2026-10-09T14:00:00.000Z",
	captureSource: RiskCaptureSource.Command,
	outcomes: [
		{
			kind: RiskRuleKind.TradeRiskAmount,
			outcome: RuleOutcome.NotSet,
			limit: null,
			actual: null,
			reason: null,
			until: null,
		},
		{
			kind: RiskRuleKind.DailyTradeCount,
			outcome: RuleOutcome.Violated,
			limit: 3,
			actual: 4,
			reason: null,
			until: null,
		},
	],
	acknowledged: true,
	note: "Clean breakout.",
	reason: null,
};

const panel = () => screen.getByRole("region", { name: "Rule check at entry" });

afterEach(cleanup);

describe("rule check at entry", () => {
	it("says why a trade has no check", () => {
		render(<TradeRuleCheck check={null} currency="USD" />);

		expect(panel().textContent).toContain(
			"This trade was imported, or logged before you set rules.",
		);
	});

	it("shows the stored outcomes, the version and the note", () => {
		render(<TradeRuleCheck check={check} currency="USD" />);

		const text = panel().textContent;
		expect(text).toContain("Trades per day: 4 of 3 Broken");
		expect(text).not.toContain("Risk per trade");
		expect(text).toContain("Rules v3, Fri 9 Oct, America/New_York");
		expect(text).toContain("Why did you take it?");
		expect(text).toContain("Clean breakout.");
	});

	it("adds today's result when it differs from the stored check", () => {
		const now = {
			version: 3,
			timezone: check.timezone,
			dayKey: check.dayKey,
			outcomes: check.outcomes.map((item) => ({
				...item,
				outcome:
					item.outcome === RuleOutcome.Violated
						? RuleOutcome.Pass
						: item.outcome,
			})),
		};
		render(<TradeRuleCheck check={check} now={now} currency="USD" />);

		expect(panel().textContent).toContain(
			"Checked again today: kept, rules v3.",
		);
	});

	it("shows no today line when the result is the same", () => {
		render(<TradeRuleCheck check={check} now={check} currency="USD" />);

		expect(panel().textContent).not.toContain("Checked again");
	});

	it("says so when the rules could not be read", () => {
		render(
			<TradeRuleCheck
				check={{
					...check,
					version: null,
					timezone: null,
					dayKey: null,
					outcomes: [],
					note: null,
					reason: "Rules could not be read",
				}}
				currency="USD"
			/>,
		);

		expect(panel().textContent).toContain("Not known: rules could not be read");
	});
});

const outcomeOf = (kind: RiskRuleKind, outcome: RuleOutcome) => ({
	kind,
	outcome,
	limit: 3,
	actual: 1,
	reason: null,
	until: null,
});

describe("the Rules line", () => {
	const count = RiskRuleKind.DailyTradeCount;
	const risk = RiskRuleKind.TradeRiskAmount;
	it.each([
		["Trades per day broken", check],
		[
			"2 broken",
			{
				...check,
				outcomes: [
					outcomeOf(count, RuleOutcome.Violated),
					outcomeOf(risk, RuleOutcome.Violated),
				],
			},
		],
		[
			"Some not known",
			{
				...check,
				outcomes: [
					outcomeOf(count, RuleOutcome.Pass),
					outcomeOf(risk, RuleOutcome.Unknown),
				],
			},
		],
		[
			"Kept at entry",
			{ ...check, outcomes: [outcomeOf(risk, RuleOutcome.Pass)] },
		],
		["No rules set", { ...check, outcomes: [] }],
		[
			"Not known",
			{ ...check, outcomes: [], reason: "Rules could not be read" },
		],
	])("says %s", (answer, ruleCheck) => {
		render(
			<QueryClientProvider client={new QueryClient()}>
				<TradeRules trade={{ id: 1, portfolioId: 2, ruleCheck } as Trade} />
			</QueryClientProvider>,
		);
		expect(
			screen.getByRole("button", { name: `Rules ${answer}` }),
		).toBeTruthy();
	});

	it("says that a kept risk rule does not count other open trades", () => {
		render(
			<QueryClientProvider client={new QueryClient()}>
				<TradeRules
					trade={
						{
							id: 1,
							portfolioId: 2,
							ruleCheck: {
								...check,
								outcomes: [outcomeOf(risk, RuleOutcome.Pass)],
							},
						} as Trade
					}
				/>
			</QueryClientProvider>,
		);
		expect(panel().textContent).toContain(
			"Trades that were open at the same time are not in it.",
		);
	});
});

// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorthALook } from "@/components/home/worth-a-look";
import { summarizeInsight } from "@/lib/insight-groups";
import type { RiskRules } from "@/lib/risk-rules";
import { counted } from "./trade-fixtures";

const saved = vi.hoisted(() => ({ rules: null as RiskRules | null }));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/hooks/use-today", () => ({
	useHomeToday: () => ({ data: { savedRules: saved.rules } }),
}));
vi.mock("@/components/dashboard/add-to-review-button", () => ({
	AddToReviewButton: () => null,
}));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

const show = (othersAvg: number | null) => {
	const pnls = Array.from({ length: 34 }, () => ({ ...counted(-38), r: null }));
	const row = {
		...summarizeInsight("after-loss", "After a loss", pnls),
		othersAvg,
	};
	const data = { habits: [], sequence: [row], dayOrder: [], usualRisk: null };
	return render(<WorthALook habits={{ data } as never} />);
};

afterEach(() => {
	cleanup();
	saved.rules = null;
});

describe("WorthALook", () => {
	it("compares the habit with the other trades, and opens its trades", () => {
		show(12);
		const link = screen.getByRole("link", {
			name: "After a loss: -$38.00 a trade, the others +$12.00. 34 trades.",
		});
		expect(link.getAttribute("href")).toContain("habit=after-loss");
		expect(
			screen.getByRole("link", { name: "Make it a rule: After a loss" }),
		).toBeTruthy();
	});

	it("is hidden without a finding", () => {
		expect(show(null).container.innerHTML).toBe("");
	});

	it("shows a rule that is already saved in place of the action", () => {
		saved.rules = { v: 1, cooldown: { afterLosses: 1, minutes: 45 } };
		show(12);
		expect(
			screen.getByText(/Your rule: wait 45 min after 1 loss in a row\./),
		).toBeTruthy();
		expect(screen.queryByText("Make it a rule")).toBeNull();
	});
});

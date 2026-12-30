// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SizingFinding } from "@/components/dashboard/sizing-finding";
import { type FormatMoney, formatMoney } from "@/lib/currency";
import { INSIGHT_FOOTER } from "@/lib/insights";

vi.mock("@/components/dashboard/add-to-review-button", () => ({
	AddToReviewButton: ({ text }: { text: (format: FormatMoney) => string }) => (
		<button type="button">{text(formatMoney)}</button>
	),
}));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@tanstack/react-router", () => import("./router-mock"));

const ids = (from: number, count: number) =>
	Array.from({ length: count }, (_, i) => from + i);

describe("SizingFinding", () => {
	it("shows the change, both cohorts, the trade links and the footer", () => {
		render(
			<SizingFinding
				sizing={{
					afterLoss: { tradeIds: ids(1, 22), withRisk: 20, medianRisk: 150 },
					other: { tradeIds: ids(100, 30), withRisk: 25, medianRisk: 100 },
					change: 50,
				}}
			/>,
		);

		expect(screen.getByRole("link", { name: "52 closed trades" })).toBeTruthy();
		expect(screen.getByText(/20 of 22 trades with initial risk/)).toBeTruthy();
		expect(screen.getByText(/median \$100\.00/)).toBeTruthy();
		expect(screen.getByText("+50% median risk after a loss")).toBeTruthy();
		expect(
			screen
				.getByRole("link", { name: "Open the 22 trades after a loss" })
				.getAttribute("href"),
		).toBe("/trades?status=CLOSED&habit=after-loss");
		expect(screen.getByRole("button").textContent).toBe(
			"Sizing after a loss: +50% median initial risk (20 trades after a loss).",
		);
		expect(screen.getByText(INSIGHT_FOOTER)).toBeTruthy();
	});

	it("shows the limitation when risk is missing", () => {
		render(
			<SizingFinding
				sizing={{
					afterLoss: { tradeIds: ids(1, 25), withRisk: 4, medianRisk: 90 },
					other: { tradeIds: ids(100, 30), withRisk: 0, medianRisk: null },
					change: null,
				}}
			/>,
		);

		expect(screen.getByText(/no median/)).toBeTruthy();
		expect(
			screen.getByText("Not enough trades with initial risk (0 of 20)"),
		).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("renders nothing with no closed trades", () => {
		const empty = { tradeIds: [], withRisk: 0, medianRisk: null };
		const { container } = render(
			<SizingFinding
				sizing={{ afterLoss: empty, other: empty, change: null }}
			/>,
		);
		expect(container.innerHTML).toBe("");
	});
});

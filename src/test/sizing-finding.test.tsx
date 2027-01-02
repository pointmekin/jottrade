// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SizingFinding } from "@/components/dashboard/sizing-finding";
import { type FormatMoney, formatMoney } from "@/lib/currency";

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
	it("shows the change, both cohorts, the trade links", () => {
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
		expect(screen.getByText(/risk known for 20 of/)).toBeTruthy();
		expect(screen.getByText("$100.00")).toBeTruthy();
		expect(screen.getByText("You risk 50% more after a loss.")).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "22 trades" }).getAttribute("href"),
		).toBe("/trades?status=CLOSED&habit=after-loss");
		expect(screen.getByRole("button").textContent).toBe(
			"Sizing after a loss: +50% median initial risk (20 trades after a loss).",
		);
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

		expect(screen.getByText("Not known")).toBeTruthy();
		expect(
			screen.getByText(/^Too few to compare\. Each row needs 20 trades/),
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

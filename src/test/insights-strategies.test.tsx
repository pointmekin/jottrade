// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import type { ComponentType } from "react";
import { expect, it, vi } from "vitest";
import type { Strategy } from "@/lib/playbook";
import { Route } from "@/routes/_authenticated/insights.strategies";
import { getPerformanceInsights } from "@/server/getInsights";
import { deleteStrategy, getStrategies } from "@/server/strategyActions";

vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		accounts: [],
		activeAccount: { id: 7, name: "Main", currency: "USD" },
		scopeId: 7,
	}),
}));
vi.mock("@/server/strategyActions", () => ({
	getStrategies: vi.fn(),
	getStrategyPerformance: vi.fn(() => new Promise(() => {})),
	deleteStrategy: vi.fn(),
}));
vi.mock("@/server/getInsights", () => ({
	getPerformanceInsights: vi.fn(),
}));
vi.mock("@/server/riskRuleActions", () => ({}));
vi.mock("@tanstack/react-router", async () => ({
	...(await import("./router-mock")),
	createFileRoute: () => (options: object) => ({
		options,
		useSearch: () => ({}),
	}),
}));

const strategy = (id: number, name: string): Strategy => ({
	id,
	userId: "u",
	name,
	description: null,
	criteria: [],
	riskGuidance: null,
	criteriaVersion: 1,
	archivedAt: null,
	sampleAccountId: null,
});
const breakout = strategy(1, "Breakout");
const fade = strategy(2, "Fade");

it("keeps the strategy in the form while a delete refreshes the list", async () => {
	vi.mocked(getStrategies)
		.mockResolvedValueOnce([breakout, fade])
		.mockResolvedValue([fade]);
	vi.mocked(getPerformanceInsights)
		.mockResolvedValueOnce({ byStrategy: [] } as never)
		.mockReturnValue(new Promise(() => {}));
	vi.mocked(deleteStrategy).mockResolvedValue({
		deleted: true,
		usedBy: 0,
	} as never);
	const Page = Route.options.component as ComponentType;
	render(
		<QueryClientProvider client={new QueryClient()}>
			<Page />
		</QueryClientProvider>,
	);

	fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
	fireEvent.click(screen.getByRole("button", { name: "Delete" }));
	const dialog = await screen.findByRole("alertdialog");
	fireEvent.click(within(dialog).getByRole("button", { name: "Delete" }));

	await waitFor(() => expect(getStrategies).toHaveBeenCalledTimes(2));
	await waitFor(() =>
		expect(screen.queryByText("Breakout", { selector: "li *" })).toBeNull(),
	);
	expect(
		screen.getByPlaceholderText<HTMLInputElement>("e.g. Breakout").value,
	).toBe("Breakout");
	expect(screen.getByRole("alertdialog").textContent).toContain("Breakout");
});

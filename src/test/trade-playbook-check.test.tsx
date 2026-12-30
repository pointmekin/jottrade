// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TradePlaybookCheck } from "@/components/journal/trade-playbook-check";
import { PlaybookCriterionKind } from "@/lib/playbook";
import { buildPlaybookCheck, CriterionResult } from "@/lib/playbook-check";
import {
	getPlaybookCheck,
	savePlaybookCheck,
} from "@/server/playbookCheckActions";

vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ activeAccount: { id: 7 } }),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({ to, children }: { to: string; children: React.ReactNode }) => (
		<a href={to}>{children}</a>
	),
}));
vi.mock("@/server/playbookCheckActions", () => ({
	getPlaybookCheck: vi.fn(),
	savePlaybookCheck: vi.fn(),
}));

const mockGet = vi.mocked(getPlaybookCheck);
const mockSave = vi.mocked(savePlaybookCheck);

const strategy = {
	id: 1,
	name: "Breakout",
	riskGuidance: "Risk 1% or less.",
	criteriaVersion: 2,
	criteria: [
		{
			id: "close",
			kind: PlaybookCriterionKind.Entry,
			text: "Price closes above the range high.",
			required: true,
		},
		{
			id: "volume",
			kind: PlaybookCriterionKind.Entry,
			text: "Volume is above average.",
			required: false,
		},
	],
};
type Loaded = Awaited<ReturnType<typeof getPlaybookCheck>>;
const loaded = (overrides: Partial<Loaded>): Loaded => ({
	revision: 3,
	initialRiskPercent: "0.8",
	strategy,
	check: null,
	isStale: false,
	...overrides,
});
const savedCheck = buildPlaybookCheck(
	strategy,
	{ close: CriterionResult.Followed, volume: CriterionResult.Broke },
	new Date("2026-10-01T08:00:00Z"),
);

/** Opens the check from its line, which has the answer in short. */
async function renderWith(data: Loaded, answer: string) {
	mockGet.mockResolvedValue(data);
	render(
		<QueryClientProvider client={new QueryClient()}>
			<TradePlaybookCheck tradeId={11} />
		</QueryClientProvider>,
	);
	const line = await screen.findByRole("button", {
		name: `Did you follow your strategy? ${answer}`,
	});
	expect(line.getAttribute("aria-expanded")).toBe("true");
}

describe("TradePlaybookCheck", () => {
	afterEach(() => {
		cleanup();
		mockGet.mockReset();
		mockSave.mockReset();
	});

	it("is hidden when the trade has no strategy and no saved check", async () => {
		mockGet.mockResolvedValue(loaded({ strategy: null }));
		const { container } = render(
			<QueryClientProvider client={new QueryClient()}>
				<TradePlaybookCheck tradeId={11} />
			</QueryClientProvider>,
		);
		await vi.waitFor(() => expect(container.innerHTML).toBe(""));
	});

	it("links to the strategies page when the playbook has no criteria", async () => {
		await renderWith(
			loaded({ strategy: { ...strategy, criteria: [] } }),
			"No rules yet",
		);

		expect(
			await screen.findByText("This strategy has no rules yet."),
		).toBeTruthy();
		expect(
			screen.getByRole("link", { name: "Add rules" }).getAttribute("href"),
		).toBe("/insights/strategies");
	});

	it("saves only the answers, after every required criterion has one", async () => {
		mockSave.mockResolvedValue({ revision: 4, check: savedCheck });
		await renderWith(loaded({}), "Not checked");

		const save = await screen.findByRole("button", { name: "Save check" });
		expect(screen.getByText("Risk 1% or less.")).toBeTruthy();
		expect(screen.getByText("Recorded initial risk: 0.80%")).toBeTruthy();
		expect(save.hasAttribute("disabled")).toBe(true);
		fireEvent.click(
			within(
				screen.getByRole("radiogroup", {
					name: "Price closes above the range high.",
				}),
			).getByRole("radio", { name: "Followed" }),
		);
		fireEvent.click(save);

		await vi.waitFor(() => expect(mockSave).toHaveBeenCalled());
		expect(mockSave).toHaveBeenCalledWith({
			data: {
				portfolioId: 7,
				id: 11,
				expectedRevision: 3,
				criteriaVersion: 2,
				results: { close: CriterionResult.Followed },
			},
		});
	});

	it("shows the saved result, the score and the snapshot text", async () => {
		await renderWith(loaded({ check: savedCheck }), "1 of 2 followed");

		expect(await screen.findByText("You followed it")).toBeTruthy();
		expect(screen.getAllByText(/1 of 2 followed/)).toHaveLength(2);
		expect(screen.getByText("Volume is above average.")).toBeTruthy();
		expect(screen.getByTitle("Followed")).toBeTruthy();
		expect(screen.getByRole("button", { name: "Check again" })).toBeTruthy();
	});

	it("marks each rule with an icon that has a name, and not with a sentence", async () => {
		const check = buildPlaybookCheck(
			strategy,
			{ close: CriterionResult.Broke },
			new Date("2026-10-01T08:00:00Z"),
		);
		await renderWith(loaded({ check }), "0 of 2 followed");

		const [broken, unanswered] = await screen.findAllByRole("listitem");
		expect(within(broken).getByTitle("Broke")).toBeTruthy();
		expect(broken.textContent).toBe("Broke:Price closes above the range high.");
		expect(within(unanswered).getByTitle("No answer")).toBeTruthy();
		expect(screen.queryByText(/You marked/)).toBeNull();
	});

	it("keeps the old text and shows the stale notice after a playbook edit", async () => {
		await renderWith(
			loaded({
				check: savedCheck,
				isStale: true,
				strategy: {
					...strategy,
					criteriaVersion: 3,
					criteria: [{ ...strategy.criteria[0], text: "New rule." }],
				},
			}),
			"1 of 2 followed, old rules",
		);

		expect(
			await screen.findByText(
				"Checked against Breakout v2. The rules are now v3.",
			),
		).toBeTruthy();
		expect(screen.getByText("Price closes above the range high.")).toBeTruthy();
		expect(screen.queryByText("New rule.")).toBeNull();
	});

	it("shows a conflict from the server", async () => {
		mockSave.mockRejectedValue(new Error("This trade changed. Reload."));
		await renderWith(loaded({}), "Not checked");

		fireEvent.click(
			within(
				await screen.findByRole("radiogroup", {
					name: "Price closes above the range high.",
				}),
			).getByRole("radio", { name: "Broke" }),
		);
		fireEvent.click(screen.getByRole("button", { name: "Save check" }));

		expect((await screen.findByRole("alert")).textContent).toContain(
			"This trade changed. Reload.",
		);
	});

	it("offers a retry when the check does not load", async () => {
		mockGet.mockRejectedValue(new Error("offline"));
		render(
			<QueryClientProvider
				client={
					new QueryClient({ defaultOptions: { queries: { retry: false } } })
				}
			>
				<TradePlaybookCheck tradeId={11} />
			</QueryClientProvider>,
		);

		expect(await screen.findByRole("button", { name: "Retry" })).toBeTruthy();
	});
});

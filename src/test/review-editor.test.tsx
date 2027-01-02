// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import type { ComponentProps, ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReviewEditor } from "@/components/reviews/review-editor";
import { ExecutionKind } from "@/lib/position";
import {
	EMPTY_REVIEW_FIELDS,
	ReviewKind,
	ReviewStatus,
	summarizeReview,
} from "@/lib/review";
import { ComplianceUnit, type RuleViolation } from "@/lib/risk-rule-compliance";
import { RiskRuleKind } from "@/lib/risk-rule-evaluation";
import {
	getRuleCompliance,
	type RuleComplianceResult,
} from "@/server/riskRuleActions";

const finishing = vi.hoisted(() => ({ isPending: false, isPaused: false }));
vi.mock("@tanstack/react-query", async (importOriginal) => ({
	...(await importOriginal<typeof import("@tanstack/react-query")>()),
	useQueryClient: () => ({ invalidateQueries: vi.fn() }),
	useMutation: () => ({ ...finishing, isError: false, mutate: vi.fn() }),
}));
vi.mock("@tanstack/react-router", () => ({
	Link: ({
		to,
		params,
		search,
		hash,
		children,
	}: {
		to: string;
		params?: { tradeId: string };
		search?: Record<string, string>;
		hash?: string;
		children: ReactNode;
	}) => {
		const path = params ? to.replace("$tradeId", params.tradeId) : to;
		const query = search ? `?${new URLSearchParams(search)}` : "";
		const fragment = hash ? `#${hash}` : "";
		return <a href={`${path}${query}${fragment}`}>{children}</a>;
	},
}));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ activeAccount: { id: 1, currency: "USD" } }),
}));
vi.mock("@/server/riskRuleActions", () => ({ getRuleCompliance: vi.fn() }));
vi.mock("@/server/reviewActions", () => ({
	getReviewPeriod: vi.fn(),
	saveReviewPeriod: vi.fn(),
	reopenReviewPeriod: vi.fn(),
	answerReviewPromise: vi.fn(),
}));
vi.mock("@/components/journal/trade-review-annotation", () => ({
	TradeReviewAnnotation: () => <textarea aria-label="Your note" />,
}));
vi.mock("@/components/journal/trade-mistakes", () => ({
	TradeMistakes: () => <p>Mistakes of the trade</p>,
}));
vi.mock("@/components/journal/trade-chart", () => ({
	TradeChart: () => null,
}));
vi.mock("@/server/importActions", () => ({ getImportBatch: vi.fn() }));
vi.mock("@/hooks/use-review-autosave", () => ({
	useReviewAutosave: () => ({
		fields: { ...EMPTY_REVIEW_FIELDS, notes: "Pending local draft" },
		revision: 1,
		status: "conflict",
		serverFields: EMPTY_REVIEW_FIELDS,
		error: null,
		edit: vi.fn(),
		flush: vi.fn(),
		reload: vi.fn(),
		resolve: vi.fn(),
	}),
}));
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

function renderEditor(
	review: ComponentProps<typeof ReviewEditor>["review"],
	kind: ReviewKind = ReviewKind.Daily,
) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	return render(
		<QueryClientProvider client={client}>
			<ReviewEditor review={review} userId="u1" portfolioId={1} kind={kind} />
		</QueryClientProvider>,
	);
}

it("shows completed saved text while retaining a conflicting local draft for recovery", () => {
	const fields = { ...EMPTY_REVIEW_FIELDS, notes: "Frozen completed notes" };
	const review = {
		fields,
		revision: 2,
		currency: "USD",
		liveCurrency: "USD",
		importChanges: [],
		promise: null,
		promiseHistory: { current: null, earlier: [], promisedBefore: [] },
		commitmentKept: null,
		window: {
			periodStart: "2026-10-02",
			periodEndExclusive: "2026-10-03",
			timezoneSnapshot: "UTC",
			dayEndsAtSnapshot: 0,
		},
		accountDay: { timeZone: "UTC", dayEndsAt: 0 },
		movedDays: [],
		period: {
			timezoneSnapshot: "UTC",
			dayEndsAtSnapshot: 0,
			status: ReviewStatus.Complete,
			id: 1,
			resultSnapshot: summarizeReview([], []),
		},
		sources: {
			trades: [],
			records: [],
			flows: [],
			results: summarizeReview([], []),
		},
		tradeLinks: [],
		flowLinks: [],
	} as unknown as ComponentProps<typeof ReviewEditor>["review"];
	vi.mocked(getRuleCompliance).mockResolvedValue(null);
	renderEditor(review);
	expect((screen.getByLabelText("Notes") as HTMLTextAreaElement).value).toBe(
		"Frozen completed notes",
	);
	expect(screen.getByRole("alert").textContent).toContain(
		"pending draft is kept",
	);
	expect(screen.getByRole("button", { name: "Copy review text" })).toBeTruthy();
});

const openReview = (window: {
	periodStart: string;
	periodEndExclusive: string;
}) =>
	({
		fields: EMPTY_REVIEW_FIELDS,
		revision: 1,
		currency: "USD",
		liveCurrency: "USD",
		importChanges: [],
		promise: null,
		promiseHistory: { current: null, earlier: [], promisedBefore: [] },
		commitmentKept: null,
		window: {
			...window,
			timezoneSnapshot: "America/New_York",
			dayEndsAtSnapshot: 0,
		},
		accountDay: { timeZone: "America/New_York", dayEndsAt: 0 },
		movedDays: [],
		period: null,
		sources: {
			trades: [],
			records: [],
			flows: [],
			results: summarizeReview([], []),
		},
		tradeLinks: [],
		flowLinks: [],
	}) as unknown as ComponentProps<typeof ReviewEditor>["review"];

const DAY = { periodStart: "2026-10-09", periodEndExclusive: "2026-10-10" };
const WEEK = { periodStart: "2026-10-05", periodEndExclusive: "2026-10-12" };

const violation = (patch: Partial<RuleViolation>): RuleViolation => ({
	kind: RiskRuleKind.DailyTradeCount,
	at: "2026-10-09T15:00:00.000Z",
	dayKey: "2026-10-09",
	tradeId: null,
	version: 1,
	timezone: "America/New_York",
	dayEndsAt: 0,
	limit: 3,
	actual: 4,
	sourceTradeIds: [41],
	imported: false,
	...patch,
});

const compliance = (
	patch: Partial<RuleComplianceResult> = {},
): RuleComplianceResult => ({
	tallies: [
		{
			kind: RiskRuleKind.DailyTradeCount,
			unit: ComplianceUnit.Day,
			pass: 0,
			violated: 1,
			unknown: 0,
		},
		{
			kind: RiskRuleKind.TradeRiskAmount,
			unit: ComplianceUnit.Trade,
			pass: 3,
			violated: 1,
			unknown: 0,
		},
	],
	violations: [
		violation({}),
		violation({
			kind: RiskRuleKind.TradeRiskAmount,
			tradeId: 42,
			limit: 100,
			actual: 150,
			sourceTradeIds: [42],
		}),
	],
	versions: [1],
	timezones: ["America/New_York"],
	clocks: [{ timeZone: "America/New_York", dayEndsAt: 0 }],
	scopeIgnored: false,
	...patch,
});

describe("rule violations in the review", () => {
	const section = () => screen.findByRole("region", { name: "Broken rules" });

	it("lists the violations of the review day with links to the source trades", async () => {
		vi.mocked(getRuleCompliance).mockResolvedValue(compliance());
		renderEditor(openReview(DAY));

		const found = await section();
		expect(found.textContent).toContain("2 broken rules");
		expect(found.textContent).toContain("Trades per day: 4 of 3");
		expect(found.textContent).toContain("Risk per trade: $150.00 of $100.00");
		expect(
			within(found)
				.getAllByRole("link")
				.map((link) => link.getAttribute("href")),
		).toEqual(["/trades/41", "/trades/42"]);
		expect(getRuleCompliance).toHaveBeenCalledWith({
			data: {
				portfolioId: 1,
				timeZone: "America/New_York",
				dayEndsAt: 0,
				dateFrom: "2026-10-09T04:00:00.000Z",
				dateTo: "2026-10-10T03:59:59.999Z",
			},
		});
	});

	it("says in one line that a clean day broke no rule", async () => {
		vi.mocked(getRuleCompliance).mockResolvedValue(
			compliance({ violations: [] }),
		);
		const open = openReview(DAY);
		renderEditor({
			...open,
			sources: {
				...open.sources,
				trades: [
					{
						id: 7,
						symbol: "EURUSD",
						side: "LONG",
						status: "CLOSED",
						entryDate: "2026-10-09T13:25:00.000Z",
						netPnl: "5",
					},
				],
			},
		} as typeof open);

		expect((await section()).textContent).toContain("No broken rules");
	});

	it("is hidden for a day with no trades and no broken rules", async () => {
		vi.mocked(getRuleCompliance).mockResolvedValue(
			compliance({ violations: [] }),
		);
		renderEditor(openReview(DAY));

		await waitFor(() => expect(getRuleCompliance).toHaveBeenCalled());
		await waitFor(() => expect(screen.queryByText(/broken rule/i)).toBeNull());
	});

	it("is hidden with no rules", async () => {
		vi.mocked(getRuleCompliance).mockResolvedValue(null);
		renderEditor(openReview(DAY));

		await waitFor(() => expect(getRuleCompliance).toHaveBeenCalled());
		await waitFor(() =>
			expect(screen.queryByRole("region", { name: "Broken rules" })).toBeNull(),
		);
		expect(screen.queryByText(/broken rule/i)).toBeNull();
	});

	it("counts each rule in the weekly review and links the week in Insights", async () => {
		vi.mocked(getRuleCompliance).mockResolvedValue(compliance());
		renderEditor(openReview(WEEK), ReviewKind.Weekly);

		const found = await section();
		expect(found.textContent).toContain("2 broken rules");
		expect(found.textContent).toContain("Trades per day: 1 time");
		expect(found.textContent).toContain("Risk per trade: 1 time");
		expect(
			within(found)
				.getByRole("link", { name: "Open the week in Insights" })
				.getAttribute("href"),
		).toBe(
			"/insights/rules?period=custom&dateFrom=2026-10-05T04%3A00%3A00.000Z&dateTo=2026-10-12T03%3A59%3A59.999Z",
		);
	});
});

it("shows each fill of a position in the window in its source row", () => {
	const open = openReview(DAY);
	const trades = [
		{
			id: 7,
			symbol: "EURUSD",
			side: "LONG",
			entryDate: "2026-10-09T13:25:00.000Z",
			fills: [
				{
					kind: ExecutionKind.Exit,
					executedAt: "2026-10-09T15:00:00.000Z",
					price: "1.1",
					quantity: "0.5",
					fees: "0",
					realizedPnl: "120.40",
					closesPosition: false,
				},
			],
		},
	] as unknown as typeof open.sources.trades;
	const review = { ...open, sources: { ...open.sources, trades } };
	vi.mocked(getRuleCompliance).mockResolvedValue(null);
	renderEditor(review);
	expect(
		screen.getByText("Partial exit 0.5 lots · +$120.40 · position still open"),
	).toBeTruthy();
});

describe("the review column", () => {
	const written = {
		intent: "Two trades at most.",
		execution: "Kept to it.",
		lesson: "Mornings work.",
		nextAction: "Stop at noon.",
		notes: "Slept badly.",
		commitmentReflection: "Mostly.",
	};
	const LABELS = {
		intent: "What was the plan?",
		execution: "What followed or broke the plan?",
		lesson: "What did you learn?",
		nextAction: "One thing to do differently tomorrow",
		notes: "Notes",
		commitmentReflection: "How did the last promise go?",
	};
	const answerOf = (label: string) =>
		screen.queryByLabelText<HTMLTextAreaElement>(label);
	const completed = (patch: object) => ({
		...openReview(DAY),
		period: {
			status: ReviewStatus.Complete,
			id: 1,
			resultSnapshot: summarizeReview([], []),
		},
		...patch,
	});
	type Shown = ComponentProps<typeof ReviewEditor>["review"];

	it("shows every saved answer of an old review with no extra step", () => {
		vi.mocked(getRuleCompliance).mockResolvedValue(null);
		renderEditor(completed({ fields: written }) as unknown as Shown);
		for (const [field, label] of Object.entries(LABELS))
			expect(answerOf(label)?.value).toBe(
				written[field as keyof typeof written],
			);
		expect(
			screen.queryByRole("button", { name: "Add another question" }),
		).toBeNull();
	});

	it("keeps a prompt with no answer behind Add another question in a draft", () => {
		vi.mocked(getRuleCompliance).mockResolvedValue(null);
		renderEditor(openReview(DAY));
		expect(answerOf(LABELS.intent)).toBeTruthy();
		expect(answerOf(LABELS.nextAction)).toBeTruthy();
		// The draft on this device has text here.
		expect(answerOf(LABELS.notes)?.value).toBe("Pending local draft");
		expect(answerOf(LABELS.lesson)).toBeNull();
		expect(
			screen.getByRole("button", { name: "Add another question" }),
		).toBeTruthy();
	});

	it("shows the numbers with no extra step, and says what the finish does", () => {
		vi.mocked(getRuleCompliance).mockResolvedValue(null);
		const open = openReview(DAY);
		const closed = (id: number, netPnl: string) => ({
			id,
			symbol: "EURUSD",
			side: "LONG",
			status: "CLOSED",
			entryDate: "2026-10-09T13:25:00.000Z",
			exitDate: "2026-10-09T15:00:00.000Z",
			netPnl,
			notes: null,
		});
		const trades = [closed(7, "120.40"), closed(8, "-20.40")];
		renderEditor({
			...open,
			sources: {
				...open.sources,
				trades,
				results: summarizeReview(trades as never, []),
			},
		} as unknown as Shown);
		const numbers = screen.getByRole("region", { name: "The day in numbers" });
		expect(numbers.textContent).toContain("Result+$100.00");
		expect(numbers.textContent).toContain("1 win, 1 loss");
		expect(numbers.textContent).toContain("50%");
		expect(numbers.textContent).toContain("What these numbers count: 2 trades");
		// There are none, so they do not take room.
		expect(numbers.textContent).not.toContain("deposits");
		expect(
			screen.getByText(/marks the 2 closed trades as reviewed/),
		).toBeTruthy();
	});

	it("locks the text while the review finishes, and not while it waits for the network", () => {
		vi.mocked(getRuleCompliance).mockResolvedValue(null);
		const open = openReview(DAY);
		const trade = {
			id: 7,
			symbol: "EURUSD",
			side: "LONG",
			entryDate: "2026-10-09T13:25:00.000Z",
		};
		const review = {
			...open,
			// The mocked answer mutation has the same state, so there is no promise here.
			sources: { ...open.sources, trades: [trade], records: [] },
		} as unknown as Shown;
		const isLocked = () => [
			screen.getByLabelText("Your note").closest("fieldset")?.disabled,
			answerOf(LABELS.intent)?.readOnly,
		];
		finishing.isPending = true;
		renderEditor(review);
		expect(isLocked()).toEqual([true, true]);
		cleanup();
		finishing.isPaused = true;
		renderEditor(review);
		expect(isLocked()).toEqual([false, false]);
		Object.assign(finishing, { isPending: false, isPaused: false });
	});

	it("shows the frozen facts of a finished review and what changed since", () => {
		vi.mocked(getRuleCompliance).mockResolvedValue(null);
		const frozen = {
			id: 7,
			symbol: "EURUSD",
			side: "LONG",
			status: "CLOSED",
			entryDate: "2026-10-09T13:25:00.000Z",
			exitDate: "2026-10-09T15:00:00.000Z",
			netPnl: "120.40",
			notes: "Waited for the retest.",
			mistake: "Early Exit",
			executionFingerprint: "a",
		};
		const live = { ...frozen, netPnl: "80.00", executionFingerprint: "b" };
		renderEditor(
			completed({
				sources: {
					trades: [live],
					records: [live],
					flows: [],
					results: summarizeReview([], []),
				},
				tradeLinks: [{ includedInSnapshot: true, snapshot: frozen }],
			}) as unknown as Shown,
		);
		const trade = screen.getByRole("listitem", { name: /^EURUSD/ });
		expect(trade.textContent).toContain("Long, 09:25");
		expect(trade.textContent).toContain("+$120.40");
		expect(trade.textContent).toContain("Waited for the retest.");
		expect(trade.textContent).toContain("Early exit");
		expect(trade.textContent).toContain("Changed since. Now +$80.00.");
		expect(screen.queryByLabelText("Your note")).toBeNull();
		expect(screen.getByText(/This review keeps the old facts/)).toBeTruthy();
	});
});

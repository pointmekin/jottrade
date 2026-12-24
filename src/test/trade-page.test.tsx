// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DisclosureLine } from "@/components/journal/disclosure-line";
import { TradeFacts } from "@/components/journal/trade-facts";
import { TradeListNav } from "@/components/journal/trade-list-nav";
import { TradeMistakes } from "@/components/journal/trade-mistakes";
import { TradePriceLine } from "@/components/journal/trade-price-line";
import { TradeResult } from "@/components/journal/trade-result";
import { type Trade, TradeSide, TradeStatus } from "@/lib/trade";
import { getPositionExecutions } from "@/server/positionActions";
import { updateTrade } from "@/server/tradeActions";

const position = vi.hoisted(() => ({ data: null as unknown }));
const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => navigate }));
vi.mock("@/hooks/use-currency", () => ({ useCurrency: () => "USD" }));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ accounts: [{ id: 7, currency: "USD" }] }),
}));
vi.mock("@/hooks/use-broker", () => ({
	useOpenPosition: () => ({ data: position.data, isPending: false }),
	useSyncBroker: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock("@/server/positionActions", () => ({ getPositionExecutions: vi.fn() }));
vi.mock("@/server/strategyActions", () => ({ getStrategies: async () => [] }));
vi.mock("@/server/riskRuleActions", () => ({}));
vi.mock("@/server/tradeRiskActions", () => ({}));
vi.mock("@/server/tradeActions", () => ({
	updateTrade: vi.fn(),
	deleteTrade: vi.fn(),
}));

const closed: Trade & { portfolioId: number } = {
	id: 1,
	portfolioId: 7,
	editRevision: 4,
	symbol: "EURUSD",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: new Date(2026, 8, 1, 8, 0),
	exitDate: new Date(2026, 8, 1, 9, 30),
	entryPrice: "1.10",
	exitPrice: "1.12",
	quantity: "0.5",
	netPnl: "1000",
	returnPercent: "1.82",
	initialStopPrice: "1.09",
	targetPrice: "1.12",
};
const bare = {
	...closed,
	exitDate: null,
	exitPrice: null,
	netPnl: null,
	returnPercent: null,
	initialStopPrice: null,
	targetPrice: null,
};

const show = (children: ReactNode) =>
	render(
		<QueryClientProvider client={new QueryClient()}>
			{children}
		</QueryClientProvider>,
	);
const result = () => screen.getByRole("region", { name: "Result" }).textContent;

afterEach(() => {
	cleanup();
	vi.clearAllMocks();
	position.data = null;
});

describe("the result", () => {
	it("is the money and one sentence for a closed trade", () => {
		show(<TradeResult trade={closed} />);
		expect(result()).toBe("+$1,000.00You closed at your target.");
	});

	it("is the state, not an empty place, for a pending trade", () => {
		show(<TradeResult trade={{ ...bare, status: TradeStatus.Pending }} />);
		expect(result()).toBe(
			"PendingWaiting to fill. No stop or target recorded.",
		);
	});

	it("is the state and the reason for an open trade without a price", () => {
		position.data = {
			price: null,
			floatingResult: null,
			readAt: null,
			gap: "MANUAL",
			broker: null,
			connectionId: null,
		};
		show(<TradeResult trade={{ ...bare, status: TradeStatus.Open }} />);
		expect(result()).toBe(
			"OpenYou logged this trade by hand, so it has no live price.No stop or target recorded.",
		);
	});
});

describe("the price line", () => {
	it("tells the levels and the times of the recorded points, and draws no path", () => {
		const { container } = show(<TradePriceLine trade={closed} />);
		expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
			"Target, exit 1.12 USD; Entry 1.10 USD; Stop 1.09 USD. entry on Sep 1, 08:00; exit on Sep 1, 09:30",
		);
		expect(container.querySelector("svg, canvas, path")).toBeNull();
	});

	it("is not drawn for one price alone", () => {
		show(<TradePriceLine trade={{ ...bare, status: TradeStatus.Pending }} />);
		expect(screen.queryByRole("img")).toBeNull();
	});

	it("names the price of a partial exit, which has no level of its own", async () => {
		const fill = { id: 1, quantity: "1", fee: "0", editRevision: 1 };
		vi.mocked(getPositionExecutions).mockResolvedValue({
			fills: [
				{ ...fill, kind: "entry", price: "1.10", executedAt: closed.entryDate },
				{
					...fill,
					id: 2,
					kind: "exit",
					price: "1.11",
					executedAt: new Date(2026, 8, 1, 9, 0),
				},
			],
		} as unknown as Awaited<ReturnType<typeof getPositionExecutions>>);
		show(
			<TradePriceLine
				trade={{
					...bare,
					status: TradeStatus.Open,
					targetPrice: "1.12",
					executionCount: 2,
				}}
			/>,
		);
		expect(await screen.findByText("Exit 1.11 USD")).toBeTruthy();
		expect(screen.getByText("Entry")).toBeTruthy();
	});

	it("says that the entry of two entry fills is an average", async () => {
		const fill = { quantity: "1", fee: "0", editRevision: 1, kind: "entry" };
		vi.mocked(getPositionExecutions).mockResolvedValue({
			fills: ["1.09", "1.11"].map((price, id) => ({
				...fill,
				id,
				price,
				executedAt: new Date(2026, 8, 1, 8 + id),
			})),
		} as unknown as Awaited<ReturnType<typeof getPositionExecutions>>);
		show(
			<TradePriceLine
				trade={{
					...bare,
					status: TradeStatus.Open,
					targetPrice: "1.12",
					executionCount: 2,
				}}
			/>,
		);
		expect(await screen.findByText("Average entry")).toBeTruthy();
	});

	it("has no time for a pending trade", () => {
		show(
			<TradePriceLine
				trade={{ ...bare, status: TradeStatus.Pending, targetPrice: "1.12" }}
			/>,
		);
		expect(screen.getByRole("img").getAttribute("aria-label")).toBe(
			"Target 1.12 USD; Entry 1.10 USD",
		);
	});
});

describe("the facts", () => {
	const facts = (trade: Trade, percent: number | null = 2) =>
		show(
			<TradeFacts
				trade={trade}
				accountReturn={{ percent, balanceAtEntry: 10500 }}
				onDeleted={vi.fn()}
			/>,
		);
	it("say what is not recorded in words", () => {
		facts({ ...bare, status: TradeStatus.Open });
		const text = screen.getByLabelText("Trade facts").textContent;
		expect(text).toContain("No strategy");
		expect(text).toContain("No stop recorded");
		expect(text).not.toContain("Exit");
		expect(text).not.toContain("Account return");
	});

	it("keep the price return and the account return with its reason", () => {
		facts(closed);
		expect(screen.getByText("1.82%")).toBeTruthy();
		expect(screen.getByText("2.00%")).toBeTruthy();
		cleanup();
		facts(closed, null);
		expect(screen.getByText("No balance at entry")).toBeTruthy();
	});

	it("change into the form and back in the same place", () => {
		facts(closed);
		fireEvent.click(screen.getByRole("button", { name: "Edit facts" }));
		expect(screen.queryByLabelText("Trade facts")).toBeNull();
		expect(screen.getByRole("group", { name: "Exit price" })).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
		expect(screen.getByLabelText("Trade facts")).toBeTruthy();
	});
});

describe("a line that opens", () => {
	it("keeps what the trader typed when it closes", () => {
		show(
			<DisclosureLine label="Playbook" value="Not checked">
				<input aria-label="Answer" />
			</DisclosureLine>,
		);
		const line = screen.getByRole("button", { name: "Playbook Not checked" });
		expect(screen.queryByLabelText("Answer")).toBeNull();
		fireEvent.click(line);
		fireEvent.change(screen.getByLabelText("Answer"), {
			target: { value: "Followed" },
		});
		fireEvent.click(line);
		fireEvent.click(line);
		expect(screen.getByLabelText<HTMLInputElement>("Answer").value).toBe(
			"Followed",
		);
	});
});

describe("mistakes", () => {
	const pressed = () =>
		screen
			.getAllByRole("button", { pressed: true })
			.map((button) => button.textContent);

	it("keep a word that is not on the list, and the chosen one can be removed", async () => {
		vi.mocked(updateTrade).mockResolvedValue({ success: true });
		show(<TradeMistakes trade={{ ...closed, mistake: "Chased entry" }} />);
		expect(pressed()).toEqual(["Chased entry"]);
		fireEvent.click(screen.getByRole("button", { name: "Chased entry" }));
		await waitFor(() =>
			expect(updateTrade).toHaveBeenCalledWith({
				data: { id: 1, expectedRevision: 4, mistake: "" },
			}),
		);
	});

	it("read the old value for None as no mistake", () => {
		show(<TradeMistakes trade={{ ...closed, mistake: "__none__" }} />);
		expect(screen.queryByRole("button", { pressed: true })).toBeNull();
	});

	it("go back to the stored word when the save fails", async () => {
		vi.mocked(updateTrade).mockRejectedValue(new Error("Trade changed."));
		show(<TradeMistakes trade={{ ...closed, mistake: "FOMO" }} />);
		fireEvent.click(screen.getByRole("button", { name: "Early Exit" }));
		expect((await screen.findByRole("alert")).textContent).toContain(
			"Trade changed.",
		);
		expect(pressed()).toEqual(["FOMO"]);
	});
});

describe("the arrows", () => {
	const neighbours = (data: unknown, isError = false) =>
		({ data, isError, refetch: vi.fn() }) as never;

	it("are absent without a list", () => {
		const { container } = show(
			<TradeListNav neighbours={neighbours(undefined)} />,
		);
		expect(container.textContent).toBe("");
	});

	it("open the trades around this one with the params of the list, and stop at the end", () => {
		show(
			<TradeListNav
				neighbours={neighbours({
					previousId: 9,
					nextId: null,
					position: 123,
					total: 123,
					page: 3,
				})}
			/>,
		);
		expect(screen.getByText("123 of 123")).toBeTruthy();
		const next = screen.getByRole("button", { name: "Next trade" });
		expect(next.getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(next);
		expect(navigate).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Previous trade" }));
		const [{ params, search }] = navigate.mock.calls[0];
		expect(params).toEqual({ tradeId: "9" });
		expect(search({ symbol: "SPY", sort: "netPnl" })).toEqual({
			symbol: "SPY",
			sort: "netPnl",
		});
	});

	it("offer a retry when the list does not load", () => {
		show(<TradeListNav neighbours={neighbours(undefined, true)} />);
		expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
	});
});

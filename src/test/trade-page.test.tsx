// @vitest-environment jsdom
import {
	onlineManager,
	QueryClient,
	QueryClientProvider,
} from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DisclosureLine } from "@/components/journal/disclosure-line";
import { TradeFacts } from "@/components/journal/trade-facts";
import { TradeListNav } from "@/components/journal/trade-list-nav";
import { TradeMistakes } from "@/components/journal/trade-mistakes";
import { TradePriceLine } from "@/components/journal/trade-price-line";
import { TradeResult } from "@/components/journal/trade-result";
import { type AddCheck, AddGap, AddOutcome } from "@/lib/losing-add";
import { QueryKey } from "@/lib/query-keys";
import { type Trade, TradeSide, TradeStatus } from "@/lib/trade";
import { getPositionExecutions } from "@/server/positionActions";
import { saveTradeMistake } from "@/server/tradeReviewActions";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const position = vi.hoisted(() => ({ data: null as unknown }));
const navigate = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", async () => ({
	Link: (await import("./router-mock")).Link,
	useNavigate: () => navigate,
	useBlocker: () => ({ status: "idle" }),
}));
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
vi.mock("@/server/tradeReviewActions", () => ({ saveTradeMistake: vi.fn() }));
vi.mock("@/server/tradeBinActions", () => ({}));
vi.mock("@/server/tradeActions", () => ({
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
			"Target, exit 1.12000 USD; Entry 1.10000 USD; Stop 1.09000 USD. entry on Sep 1, 08:00; exit on Sep 1, 09:30",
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
		expect(await screen.findByText("Exit 1.11000 USD")).toBeTruthy();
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
			"Target 1.12000 USD; Entry 1.10000 USD",
		);
	});
});

describe("the facts", () => {
	const facts = (
		trade: Trade,
		percent: number | null = 2,
		losingAdd: AddCheck | null = null,
	) =>
		show(
			<TradeFacts
				trade={trade}
				accountReturn={{ percent, balanceAtEntry: 10500 }}
				losingAdd={losingAdd}
				onDeleted={vi.fn()}
			/>,
		);
	it("say what is not recorded in words", () => {
		facts({ ...bare, status: TradeStatus.Open });
		const text = screen.getByLabelText("Trade facts").textContent;
		expect(text).toContain("Size0.5 lots");
		expect(text).not.toContain("Exit");
		expect(text).not.toContain("Account return");
	});

	it("keep the price return and the account return with its reason", () => {
		facts(closed);
		expect(screen.getByText("+200 pips (+1.82%)")).toBeTruthy();
		expect(screen.getByText("+2.00%")).toBeTruthy();
		cleanup();
		facts(closed, null);
		expect(screen.getByText("No balance at entry")).toBeTruthy();
	});

	it("give a move against a short a minus, in the words of its instrument", () => {
		facts({
			...closed,
			symbol: "XAUUSD",
			side: TradeSide.Short,
			entryPrice: "4119.8",
			exitPrice: "4127.8",
			returnPercent: "-0.19",
		});
		expect(screen.getByText("-8.000 USD (-0.19%)")).toBeTruthy();
	});

	it("have the prices of a trade without fills of its own, and leave the others to the fills", () => {
		facts(closed);
		const text = () => screen.getByLabelText("Trade facts").textContent;
		expect(text()).toContain("Entry1.10000 USD");
		expect(text()).toContain("Exit1.12000 USD");
		cleanup();
		facts({ ...closed, executionCount: 3 });
		expect(text()).not.toMatch(/Entry|Exit/);
	});

	it("give the planned entry of a pending trade, which has no fill", () => {
		facts({ ...bare, status: TradeStatus.Pending });
		expect(screen.getByLabelText("Trade facts").textContent).toContain(
			"Planned entry1.10000 USD",
		);
	});

	it("name both entries of an add to a losing trade, and open the earlier trade", () => {
		const entryAt = (tradeId: number, hour: number, price: number) => ({
			tradeId,
			at: new Date(Date.UTC(2026, 8, 1, hour)),
			price,
		});
		const add = {
			outcome: AddOutcome.Added,
			earlier: entryAt(9, 8, 1.1),
			entry: entryAt(1, 9, 1.09),
			average: 1.1,
		};
		const text = () => screen.getByText(/^Added to a losing trade/).textContent;
		facts(closed, 2, add);
		expect(text()).toMatch(
			/^Added to a losing trade: you entered at 1\.10000 USD on Sep 1, \d\d:00, then at 1\.09000 USD on Sep 1, \d\d:00\.$/,
		);
		expect(
			screen.getByRole("link", { name: /^1\.10000 USD/ }).getAttribute("href"),
		).toBe("/trades/9");
		cleanup();
		facts(closed, 2, { ...add, average: 1.095 });
		expect(text()).toContain(", below your average of 1.09500 USD.");
	});

	it("say why an add is not known, and nothing when there was none", () => {
		facts(closed, 2, { outcome: AddOutcome.Unknown, gap: AddGap.OwnPrice });
		expect(
			screen.getByText(
				"Added to a losing trade: not known, because this trade has no entry price.",
			),
		).toBeTruthy();
		cleanup();
		facts(closed, 2, { outcome: AddOutcome.NotAdded });
		expect(screen.queryByText(/^Added to a losing trade/)).toBeNull();
	});

	it("change into the form and back in the same place", () => {
		facts(closed);
		fireEvent.click(screen.getByRole("button", { name: "Edit facts" }));
		expect(screen.queryByLabelText("Trade facts")).toBeNull();
		expect(screen.getByLabelText("Exit price")).toBeTruthy();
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
		vi.mocked(saveTradeMistake).mockResolvedValue({ success: true });
		show(<TradeMistakes trade={{ ...closed, mistake: "Chased entry" }} />);
		expect(pressed()).toEqual(["Chased entry"]);
		fireEvent.click(screen.getByRole("button", { name: "Chased entry" }));
		await waitFor(() =>
			expect(saveTradeMistake).toHaveBeenCalledWith({
				data: { id: 1, expected: ["Chased entry"], mistake: "" },
			}),
		);
	});

	it("say the same thing once when a stored word is the new name of a list word", () => {
		show(<TradeMistakes trade={{ ...closed, mistake: "Moved stop" }} />);
		expect(pressed()).toEqual(["Moved stop"]);
		expect(screen.getAllByRole("button", { name: "Moved stop" })).toHaveLength(
			1,
		);
	});

	it("take one of several away, also when an import used other words", async () => {
		vi.mocked(saveTradeMistake).mockResolvedValue({ success: true });
		show(<TradeMistakes trade={{ ...closed, mistake: "FOMO, Moved stop" }} />);
		expect(pressed().sort()).toEqual(["FOMO", "Moved stop"]);
		fireEvent.click(screen.getByRole("button", { name: "Moved stop" }));
		await waitFor(() =>
			expect(saveTradeMistake).toHaveBeenCalledWith({
				data: { id: 1, expected: ["FOMO, Moved stop"], mistake: "FOMO" },
			}),
		);
	});

	it("explain the one under the pointer", () => {
		show(<TradeMistakes trade={closed} />);
		const chased = screen.getByRole("button", { name: "Chased" });
		expect(screen.queryByText("Chased.")).toBeNull();
		fireEvent.pointerEnter(chased);
		expect(screen.getByText("Chased.")).toBeTruthy();
		expect(
			document.getElementById(chased.getAttribute("aria-describedby") ?? "")
				?.textContent,
		).toBe("You entered after the price had already moved away.");
	});

	it("start with five on the page of a trade, and keep the place of one that goes away", () => {
		vi.mocked(saveTradeMistake).mockResolvedValue({ success: true });
		show(
			<TradeMistakes
				trade={{ ...closed, mistake: "Moved Stop Loss" }}
				isShort
			/>,
		);
		const names = () =>
			screen.getAllByRole("button").map((button) => button.textContent);
		expect(names()).toHaveLength(6);
		expect(names().slice(-2)).toEqual(["Moved stop", "4 more"]);
		fireEvent.click(screen.getByRole("button", { name: "Moved stop" }));
		expect(names().slice(-2)).toEqual(["Moved stop", "4 more"]);
		fireEvent.click(screen.getByRole("button", { name: "4 more" }));
		expect(names()).toHaveLength(9);
	});

	it("describe a mistake whose stored word has a space", () => {
		show(<TradeMistakes trade={closed} />);
		expect(
			screen.getByRole("button", { name: "Oversized", description: /\w/ }),
		).toBeTruthy();
	});

	it("save the stored word, not its name", async () => {
		vi.mocked(saveTradeMistake).mockResolvedValue({ success: true });
		show(<TradeMistakes trade={closed} />);
		fireEvent.click(screen.getByRole("button", { name: "Oversized" }));
		await waitFor(() =>
			expect(saveTradeMistake).toHaveBeenCalledWith({
				data: {
					id: 1,
					expected: [""],
					mistake: "Oversize Position",
				},
			}),
		);
	});

	it("keep a second press during a save, and send it after the first", async () => {
		let finish = () => {};
		vi.mocked(saveTradeMistake).mockReset();
		vi.mocked(saveTradeMistake)
			.mockReturnValueOnce(
				new Promise((resolve) => {
					finish = () => resolve({ success: true });
				}) as never,
			)
			.mockResolvedValue({ success: true });
		show(<TradeMistakes trade={closed} />);
		fireEvent.click(screen.getByRole("button", { name: "FOMO" }));
		await waitFor(() => expect(pressed()).toEqual(["FOMO"]));
		fireEvent.click(screen.getByRole("button", { name: "Chased" }));
		await waitFor(() => expect(pressed()).toEqual(["FOMO", "Chased"]));
		expect(saveTradeMistake).toHaveBeenCalledTimes(1);
		expect(screen.queryByText(/You are offline/)).toBeNull();
		act(() => onlineManager.setOnline(false));
		expect(screen.getByText(/You are offline/)).toBeTruthy();
		act(() => onlineManager.setOnline(true));
		finish();
		await waitFor(() =>
			expect(saveTradeMistake).toHaveBeenLastCalledWith({
				data: { id: 1, expected: ["", "FOMO"], mistake: "FOMO,Chased" },
			}),
		);
	});

	it("say it when a save fails after the trader left the trade, and know the new word after a save", async () => {
		const client = new QueryClient();
		const key = [QueryKey.Trade, 7, 1];
		client.setQueryData(key, closed);
		const showOn1 = () =>
			render(
				<QueryClientProvider client={client}>
					<TradeMistakes trade={closed} />
				</QueryClientProvider>,
			);
		vi.mocked(saveTradeMistake).mockResolvedValue({ success: true });
		showOn1().getByRole("button", { name: "FOMO" }).click();
		cleanup();
		await waitFor(() =>
			expect(client.getQueryData(key)).toMatchObject({ mistake: "FOMO" }),
		);
		expect(toast.error).not.toHaveBeenCalled();

		vi.mocked(saveTradeMistake).mockRejectedValue(new Error("Failed to fetch"));
		showOn1().getByRole("button", { name: "FOMO" }).click();
		cleanup();
		await waitFor(() =>
			expect(toast.error).toHaveBeenCalledWith(
				"The mistakes of EURUSD were not saved. Failed to fetch",
			),
		);
	});

	it("read the old value for None as no mistake", () => {
		show(<TradeMistakes trade={{ ...closed, mistake: "__none__" }} />);
		expect(screen.queryByRole("button", { pressed: true })).toBeNull();
	});

	it("go back to the stored word when the save fails", async () => {
		vi.mocked(saveTradeMistake).mockRejectedValue(new Error("Trade changed."));
		show(<TradeMistakes trade={{ ...closed, mistake: "FOMO" }} />);
		fireEvent.click(screen.getByRole("button", { name: "Early exit" }));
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
			<TradeListNav neighbours={neighbours(undefined)} onOpen={vi.fn()} />,
		);
		expect(container.textContent).toBe("");
	});

	it("open the trades around this one with their place in the list, and stop at the end", () => {
		const onOpen = vi.fn();
		show(
			<TradeListNav
				neighbours={neighbours({
					previousId: 9,
					nextId: null,
					position: 123,
					total: 123,
					page: 3,
				})}
				onOpen={onOpen}
			/>,
		);
		expect(screen.getByText("123 of 123")).toBeTruthy();
		const next = screen.getByRole("button", { name: "Next trade" });
		expect(next.getAttribute("aria-disabled")).toBe("true");
		fireEvent.click(next);
		expect(onOpen).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("button", { name: "Previous trade" }));
		expect(onOpen).toHaveBeenCalledWith(9, 122);
	});

	it("offer a retry when the list does not load", () => {
		show(
			<TradeListNav
				neighbours={neighbours(undefined, true)}
				onOpen={vi.fn()}
			/>,
		);
		expect(screen.getByRole("button", { name: /Try again/ })).toBeTruthy();
	});
});

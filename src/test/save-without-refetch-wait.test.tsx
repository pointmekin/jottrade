// @vitest-environment jsdom
import {
	QueryClient,
	QueryClientProvider,
	useQuery,
} from "@tanstack/react-query";
import {
	act,
	cleanup,
	fireEvent,
	render,
	renderHook,
	screen,
	waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CommandPreview } from "@/components/command-palette/command-preview";
import { GroupedPosition } from "@/components/journal/grouped-position";
import { TradeEntryForm } from "@/components/journal/TradeEntryForm";
import { useBulkEdit } from "@/hooks/use-bulk-edit";
import { QueryKey } from "@/lib/query-keys";
import type { Trade } from "@/lib/trade";
import { BulkTradeAction } from "@/lib/trade-tag";
import { ungroupPosition } from "@/server/positionActions";
import { bulkEditTrades } from "@/server/tagActions";
import { createTrade } from "@/server/tradeActions";
import { withUse } from "./accounts-mock";

const account = { id: 7, name: "Main", currency: "USD" };
vi.mock("@/server/tradeTemplateActions", () => ({
	getTradeTemplates: async () => [],
}));
vi.mock("@/server/savedSymbolActions", () => ({
	getSavedSymbols: async () => [],
}));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () =>
		withUse({
			accounts: [account],
			activeAccount: account,
			scopeId: account.id,
		}),
}));
vi.mock("@/hooks/use-position-executions", () => ({
	usePositionExecutions: () => ({ data: { legs: [{ id: 1 }, { id: 2 }] } }),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "u1" } } }) },
}));
vi.mock("@/server/homeActions", () => ({ getHomeToday: vi.fn() }));
vi.mock("@/server/cashFlowActions", () => ({ addCashFlow: vi.fn() }));
vi.mock("@/server/tradeActions", () => ({ createTrade: vi.fn() }));
vi.mock("@/server/tagActions", () => ({ bulkEditTrades: vi.fn() }));
vi.mock("@/server/positionActions", () => ({ ungroupPosition: vi.fn() }));
vi.mock("@/server/riskRuleActions", () => ({
	getRuleContext: async () => ({ version: null }),
}));
vi.mock("@/server/strategyActions", () => ({ getStrategies: async () => [] }));
vi.mock("@/server/tradeRiskActions", () => ({ getOpenRisk: async () => [] }));
vi.mock("@/server/getAnalytics", () => ({
	getAnalytics: async () => ({ stats: { totalBalance: 10000 } }),
}));
vi.mock("@tanstack/react-router", () => ({ Link: () => null }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const never = () => new Promise<never>(() => {});
let readTrades = vi.fn();

/** A page that shows the trades, so a save makes it read them again. */
function Page({ children }: { children?: ReactNode }) {
	const trades = useQuery({
		queryKey: [QueryKey.Trades],
		queryFn: () => readTrades(),
	});
	return (
		<>
			<p>{trades.isSuccess ? "Trades shown" : "No trades"}</p>
			{children}
		</>
	);
}

async function setup(child?: ReactNode) {
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	const wrapper = ({ children }: { children: ReactNode }) => (
		<QueryClientProvider client={client}>{children}</QueryClientProvider>
	);
	render(<Page>{child}</Page>, { wrapper });
	await screen.findByText("Trades shown");
	return { client, wrapper };
}

const fill = (label: string, value: string) =>
	fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) =>
	fireEvent.click(screen.getByRole("button", { name }));

function logTrade() {
	fill("Symbol", "AAPL");
	fill("Entry", "100");
	fill("Size, units", "2");
	press("Log trade");
}

beforeEach(() => {
	localStorage.clear();
	readTrades = vi.fn().mockResolvedValueOnce([]).mockImplementation(never);
	vi.mocked(createTrade).mockResolvedValue({
		success: true,
		id: 1,
		duplicate: false,
		ruleCheck: null,
	});
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("a save does not wait for the page to read again", () => {
	it("closes Log trade while the trades still load", async () => {
		const onSuccess = vi.fn();
		await setup(<TradeEntryForm onSuccess={onSuccess} />);
		logTrade();
		await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
		expect(toast.success).toHaveBeenCalledWith("Trade saved to journal");
		expect(readTrades).toHaveBeenCalledTimes(2);
	});

	it("does not log the trade again while the panel closes", async () => {
		const onSuccess = vi.fn();
		await setup(<TradeEntryForm onSuccess={onSuccess} />);
		logTrade();
		await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
		await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
		const button = screen.getByRole("button", { name: "Log trade" });
		expect(button.matches(":disabled")).toBe(true);
	});

	it("does not call a failed read a failed save", async () => {
		readTrades.mockReset().mockResolvedValueOnce([]);
		readTrades.mockRejectedValue(new Error("Connection lost"));
		const { client } = await setup(<TradeEntryForm />);
		logTrade();
		await waitFor(() =>
			expect(client.getQueryState([QueryKey.Trades])?.status).toBe("error"),
		);
		expect(toast.success).toHaveBeenCalledOnce();
		expect(screen.queryByText(/Not saved/)).toBeNull();
	});

	it("closes Find or ask while the trades still load", async () => {
		const onSuccess = vi.fn();
		await setup(
			<CommandPreview
				intent={{
					type: "trade",
					params: {
						symbol: "AAPL",
						side: "LONG",
						entryPrice: "100",
						quantity: "1",
					},
				}}
				onBack={() => {}}
				onSuccess={onSuccess}
			/>,
		);
		press("Confirm and save");
		await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
		expect(readTrades).toHaveBeenCalledTimes(2);
	});

	it("leaves an ungrouped position while the trades still load", async () => {
		vi.mocked(ungroupPosition).mockResolvedValue({} as never);
		const onUngrouped = vi.fn();
		await setup(
			<GroupedPosition trade={{ id: 3 } as Trade} onUngrouped={onUngrouped} />,
		);
		press("Ungroup");
		press("Ungroup");
		await waitFor(() => expect(onUngrouped).toHaveBeenCalledOnce());
		expect(readTrades).toHaveBeenCalledTimes(2);
	});

	it.each([
		["ends a bulk edit", true],
		["keeps the tag button of one trade waiting", false],
	])("%s while the trades still load", async (_name, notify) => {
		vi.mocked(bulkEditTrades).mockResolvedValue({ selected: 1, changed: 1 });
		const { wrapper } = await setup();
		const { result } = renderHook(() => useBulkEdit({ notify }), { wrapper });
		const change = { action: BulkTradeAction.MarkReviewed } as const;
		act(() => result.current.mutate({ tradeIds: [1], change }));
		await waitFor(() => expect(readTrades).toHaveBeenCalledTimes(2));
		await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
		expect(result.current.isPending).toBe(!notify);
	});
});

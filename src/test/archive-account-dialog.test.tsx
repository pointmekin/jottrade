// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ArchiveAccountDialog } from "@/components/account/archive-account-dialog";
import { ArchivedNotice } from "@/components/account/archived-notice";
import { nextDefault, openTradesText } from "@/lib/account-archive";
import { Broker } from "@/lib/broker";
import { TradeSide } from "@/lib/trade";
import {
	archiveTradingAccount,
	restoreTradingAccount,
} from "@/server/accountArchiveActions";
import { getBrokerConnections } from "@/server/brokerActions";
import { getOpenPositions } from "@/server/homeActions";
import type { AccountRecord } from "@/server/portfolioActions";
import { withUse } from "./accounts-mock";

const account = (id: number, name: string, extra = {}) =>
	({
		id,
		name,
		isDefault: false,
		isSample: false,
		archivedAt: null,
		...extra,
	}) as AccountRecord;
const MAIN = account(1, "Main", { isDefault: true });
const PROP = account(2, "Prop");
const SAMPLE = account(3, "Sample", { isSample: true });
const OLD = account(4, "Old", { archivedAt: "2026-09-01T00:00:00Z" });

const state = vi.hoisted(() => ({
	accounts: [] as AccountRecord[],
	activeAccount: undefined as AccountRecord | undefined,
	leaveAccount: vi.fn(),
}));
vi.mock("@/hooks/use-accounts", () => ({ useAccounts: () => withUse(state) }));
vi.mock("@/server/brokerActions", () => ({ getBrokerConnections: vi.fn() }));
vi.mock("@/server/accountArchiveActions", () => ({
	archiveTradingAccount: vi.fn(),
	restoreTradingAccount: vi.fn(),
}));
vi.mock("@/server/homeActions", () => ({ getOpenPositions: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const openTrades = (trades: object[]) =>
	vi.mocked(getOpenPositions).mockResolvedValue(trades as never);
const newClient = () =>
	new QueryClient({
		defaultOptions: {
			queries: { retry: false, staleTime: 60_000 },
			mutations: { retry: false },
		},
	});
const inClient = (node: React.ReactNode, client = newClient()) =>
	render(<QueryClientProvider client={client}>{node}</QueryClientProvider>);
const press = () => screen.getByRole("button", { name: /^Archiv/ });
const isDisabled = () => press().hasAttribute("disabled");

beforeEach(() => {
	state.accounts = [MAIN, PROP, SAMPLE, OLD];
	state.activeAccount = undefined;
	vi.mocked(getBrokerConnections).mockResolvedValue([]);
	openTrades([]);
	vi.mocked(archiveTradingAccount).mockResolvedValue({ success: true });
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

it("names the open trades, the sync that stops and the next default account", async () => {
	openTrades([{ symbol: "XAUUSD", side: TradeSide.Long }]);
	vi.mocked(getBrokerConnections).mockResolvedValue([
		{ portfolioId: 1, broker: Broker.Exness },
	] as never);
	inClient(<ArchiveAccountDialog account={MAIN} onClose={vi.fn()} />);
	expect(isDisabled()).toBe(true);
	expect(
		await screen.findByText(/^1 trade is still open: XAUUSD Long\./),
	).toBeTruthy();
	expect(screen.getByText(/^The sync with Exness stops\./)).toBeTruthy();
	expect(screen.getByText("Prop becomes your default account.")).toBeTruthy();
	expect(isDisabled()).toBe(false);
});

it("archives one time for a double press", async () => {
	vi.mocked(archiveTradingAccount).mockReturnValue(new Promise(() => {}));
	const onClose = vi.fn();
	inClient(<ArchiveAccountDialog account={PROP} onClose={onClose} />);
	await waitFor(() => expect(isDisabled()).toBe(false));
	fireEvent.click(press());
	fireEvent.click(press());
	await waitFor(() => expect(press().textContent).toBe("Archiving…"));
	expect(archiveTradingAccount).toHaveBeenCalledOnce();
	expect(archiveTradingAccount).toHaveBeenCalledWith({ data: { id: 2 } });
	expect(onClose).not.toHaveBeenCalled();
});

it("stays open and says why when the archive does not work", async () => {
	vi.mocked(archiveTradingAccount).mockRejectedValue(new Error("No network."));
	const onClose = vi.fn();
	inClient(<ArchiveAccountDialog account={PROP} onClose={onClose} />);
	await waitFor(() => expect(isDisabled()).toBe(false));
	fireEvent.click(press());
	expect((await screen.findByRole("alert")).textContent).toBe("No network.");
	expect(onClose).not.toHaveBeenCalled();
	expect(isDisabled()).toBe(false);
});

it("does not archive before it knows the open trades, and can read them again", async () => {
	vi.mocked(getOpenPositions).mockRejectedValueOnce(new Error("No network."));
	inClient(<ArchiveAccountDialog account={PROP} onClose={vi.fn()} />);
	expect((await screen.findByRole("alert")).textContent).toContain(
		"The open trades and the broker sync did not load.",
	);
	expect(isDisabled()).toBe(true);
	fireEvent.click(screen.getByRole("button", { name: "Try again" }));
	await waitFor(() => expect(isDisabled()).toBe(false));
});

it("reads the open trades and the broker again each time it opens", async () => {
	const client = newClient();
	const dialog = (account: AccountRecord | null) => (
		<QueryClientProvider client={client}>
			<ArchiveAccountDialog account={account} onClose={vi.fn()} />
		</QueryClientProvider>
	);
	const { rerender } = render(dialog(PROP));
	await waitFor(() => expect(isDisabled()).toBe(false));
	rerender(dialog(null));
	openTrades([{ symbol: "XAUUSD", side: TradeSide.Long }]);
	vi.mocked(getBrokerConnections).mockResolvedValue([
		{ portfolioId: 2, broker: Broker.Exness },
	] as never);
	rerender(dialog(PROP));
	expect(isDisabled()).toBe(true);
	expect(await screen.findByText(/XAUUSD Long/)).toBeTruthy();
	expect(screen.getByText(/^The sync with Exness stops\./)).toBeTruthy();
	expect(isDisabled()).toBe(false);
});

it("does not archive before it knows the broker sync", async () => {
	vi.mocked(getBrokerConnections).mockRejectedValueOnce(new Error("No."));
	inClient(<ArchiveAccountDialog account={PROP} onClose={vi.fn()} />);
	expect(await screen.findByRole("alert")).toBeTruthy();
	expect(isDisabled()).toBe(true);
	fireEvent.click(screen.getByRole("button", { name: "Try again" }));
	await waitFor(() => expect(isDisabled()).toBe(false));
});

it("keeps the last account in use, also next to a sample and an archived one", () => {
	state.accounts = [MAIN, SAMPLE, OLD];
	inClient(<ArchiveAccountDialog account={MAIN} onClose={vi.fn()} />);
	expect(
		screen.getByText("Main is the only account that you use"),
	).toBeTruthy();
	expect(screen.queryByRole("button", { name: "Archive" })).toBeNull();
	expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
});

it("says on a page that the open account is archived, and uses it again", async () => {
	vi.mocked(restoreTradingAccount).mockResolvedValue({ success: true });
	state.activeAccount = PROP;
	const { unmount } = inClient(<ArchivedNotice />);
	expect(screen.queryByRole("region")).toBeNull();
	unmount();
	state.activeAccount = OLD;
	inClient(
		<>
			<h1 tabIndex={-1}>Trades</h1>
			<ArchivedNotice />
		</>,
	);
	expect(
		screen.getByRole("region", { name: "Archived account" }).textContent,
	).toContain("It takes no new trades.");
	const again = screen.getByRole("button", { name: "Use again" });
	again.focus();
	fireEvent.click(again);
	fireEvent.click(again);
	await waitFor(() =>
		expect(document.activeElement).toBe(screen.getByRole("heading")),
	);
	expect(restoreTradingAccount).toHaveBeenCalledOnce();
	expect(restoreTradingAccount).toHaveBeenCalledWith({ data: { id: 4 } });
});

it("gives the default to the oldest account that is not the sample", () => {
	expect(nextDefault([SAMPLE, PROP, MAIN], 2)).toBe(MAIN);
	expect(nextDefault([SAMPLE, MAIN], 1)).toBeUndefined();
});

it("names five open trades and counts the others", () => {
	const trades = Array.from({ length: 7 }, (_, index) => ({
		symbol: `S${index}`,
		side: TradeSide.Short,
	}));
	expect(openTradesText(trades)).toContain(
		"7 trades are still open: S0 Short, S1 Short, S2 Short, S3 Short, S4 Short and 2 more.",
	);
});

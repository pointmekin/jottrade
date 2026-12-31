import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { vi } from "vitest";
import { CommandPalette } from "@/components/command-palette/command-palette";
import { serverSetupQuery } from "@/hooks/use-server-setup";
import type { FoundTrade, FoundTrades } from "@/lib/find-trades";
import { TradeSide, TradeStatus } from "@/lib/trade";

export const NOTHING_FOUND: FoundTrades = {
	trades: [],
	symbols: [],
	hasMore: false,
};

export const foundTrade = (extra: Partial<FoundTrade> = {}): FoundTrade => ({
	id: 1,
	portfolioId: 1,
	symbol: "XAUUSD",
	side: TradeSide.Long,
	status: TradeStatus.Closed,
	entryDate: new Date("2026-02-01T10:00:00Z"),
	exitDate: new Date("2026-02-01T12:00:00Z"),
	netPnl: "50",
	realizedR: null,
	context: null,
	open: null,
	...extra,
});

/** jsdom has neither; cmdk needs both. */
export function stubListLayout() {
	vi.stubGlobal(
		"ResizeObserver",
		class {
			observe() {}
			unobserve() {}
			disconnect() {}
		},
	);
	HTMLElement.prototype.scrollIntoView = vi.fn();
}

export function openPalette(
	text?: string,
	modifier: { ctrlKey?: boolean; metaKey?: boolean } = { metaKey: true },
	gemini = true,
) {
	const palette = { close: () => {} };
	function Harness() {
		const [open, setOpen] = useState(false);
		palette.close = () => setOpen(false);
		return <CommandPalette open={open} onOpenChange={setOpen} />;
	}
	const client = new QueryClient({
		defaultOptions: { queries: { retry: false } },
	});
	client.setQueryData(serverSetupQuery.queryKey, {
		google: false,
		gemini,
		screenshots: false,
		email: false,
		aiConnections: false,
		signUp: true,
	});
	const view = render(
		<QueryClientProvider client={client}>
			<Harness />
		</QueryClientProvider>,
	);
	fireEvent.keyDown(document, { key: "k", ...modifier });
	if (text !== undefined) type(text);
	return { ...view, close: () => palette.close() };
}

export const type = (text: string) =>
	fireEvent.change(screen.getByRole("combobox"), { target: { value: text } });

export const press = (key: string) =>
	fireEvent.keyDown(screen.getByRole("combobox"), {
		key,
		keyCode: key === "Enter" ? 13 : 0,
	});

export const chosenRow = () =>
	screen
		.queryAllByRole("option")
		.find((row) => row.getAttribute("aria-selected") === "true")?.textContent;

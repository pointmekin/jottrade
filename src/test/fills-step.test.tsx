// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportBatchZone } from "@/components/journal/import-batch-zone";
import { ImportKind } from "@/lib/import-batch";
import { stageImport } from "@/server/importActions";
import {
	FIRST_FILLS,
	flexQuery,
	type InventedFill,
	OTHER_ROWS,
} from "./ibkr-fixture";

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
	useNavigate: () => vi.fn(),
}));
const accounts = vi.hoisted(() => [
	{ id: 1, name: "Account A", currency: "USD" },
]);
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ activeAccount: accounts[0], accounts }),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: {
		useSession: () => ({ data: { user: { id: "fixture-user" } } }),
	},
}));
vi.mock("@/server/importActions", () => ({
	stageImport: vi.fn(),
	repairImportRow: vi.fn(),
	commitImport: vi.fn(),
}));
vi.mock("@/server/importFormatActions", () => ({
	getImportFormats: vi.fn(async () => []),
	saveImportFormat: vi.fn(),
	renameImportFormat: vi.fn(),
	deleteImportFormat: vi.fn(),
}));
vi.mock("@/server/savedSymbolActions", () => ({
	getSavedSymbols: vi.fn(async () => []),
	saveSymbol: vi.fn(),
	deleteSavedSymbol: vi.fn(),
}));

function chooseFile(fills: InventedFill[], without?: string[]) {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<ImportBatchZone />
		</QueryClientProvider>,
	);
	fireEvent.click(screen.getByRole("checkbox"));
	const input = document.querySelector('input[type="file"]');
	if (!input) throw Error("File input not found.");
	const csv = flexQuery(fills, without);
	const file = Object.assign(new File([csv], "flex.csv"), {
		text: async () => csv,
	});
	fireEvent.change(input, {
		target: { files: [file] },
	});
}
const check = () =>
	screen.getByRole<HTMLButtonElement>("button", { name: "Check the trades" });
const form = () =>
	screen.findByRole("form", { name: "Interactive Brokers Flex Query" });

describe("the step for a Flex Query", () => {
	afterEach(() => {
		cleanup();
		vi.mocked(stageImport).mockReset();
	});

	it("names the file, and starts with the time of New York", async () => {
		vi.mocked(stageImport).mockRejectedValueOnce(Error("Stop here."));
		chooseFile([...FIRST_FILLS, ...OTHER_ROWS]);
		await form();
		expect(
			screen.getByText(
				/flex.csv is a Flex Query of Interactive Brokers. It has 10 fills in 6 symbols, and they go to Account A./,
			),
		).toBeTruthy();
		expect(screen.getByText(/1 fill of an option/)).toBeTruthy();
		expect(
			screen.queryByRole("form", { name: "Match the columns" }),
		).toBeNull();
		fireEvent.click(check());
		await screen.findByRole("alert");
		expect(stageImport).toHaveBeenCalledExactlyOnceWith({
			data: expect.objectContaining({
				kind: ImportKind.Trades,
				matched: expect.objectContaining({
					format: expect.objectContaining({
						platform: "ibkr",
						timeZone: "America/New_York",
					}),
				}),
			}),
		});
	});

	it("asks for the account when the file has two", async () => {
		const other = { ...FIRST_FILLS[0], id: "901", account: "U0000002" };
		chooseFile([...FIRST_FILLS, other]);
		await form();
		expect(check().disabled).toBe(true);
	});

	it("opens the matching step when the query has no realized result", async () => {
		chooseFile(FIRST_FILLS, ["FifoPnlRealized"]);
		await screen.findByRole("form", { name: "Match the columns" });
		expect(screen.getByText(/FifoPnlRealized/)).toBeTruthy();
	});

	it("says which account a file in another currency needs", async () => {
		chooseFile(FIRST_FILLS.map((fill) => ({ ...fill, currency: "EUR" })));
		expect((await screen.findByRole("alert")).textContent).toContain(
			"The fills in this file are in EUR, and the import is in USD.",
		);
		expect(stageImport).not.toHaveBeenCalled();
	});
});

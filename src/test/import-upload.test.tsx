// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportBatchZone } from "@/components/journal/import-batch-zone";
import { ImportKind } from "@/lib/import-batch";
import { stageImport } from "@/server/importActions";

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
	useNavigate: () => vi.fn(),
}));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({
		activeAccount: { id: 1, name: "Account A", currency: "USD" },
		accounts: [{ id: 1, name: "Account A", currency: "USD" }],
	}),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: {
		useSession: () => ({ data: { user: { id: "fixture-user" } } }),
	},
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
vi.mock("@/server/importActions", () => ({
	stageImport: vi.fn(),
	repairImportRow: vi.fn(),
	commitImport: vi.fn(),
}));

function selectFile(file: File, confirmFirst = false) {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<ImportBatchZone kind={ImportKind.Trades} />
		</QueryClientProvider>,
	);
	if (confirmFirst) fireEvent.click(screen.getByRole("checkbox"));
	const input = document.querySelector('input[type="file"]');
	if (!input) throw Error("File input not found.");
	fireEvent.change(input, { target: { files: [file] } });
}

function upload(file: File) {
	selectFile(file, true);
}

describe("import upload messages", () => {
	afterEach(() => {
		cleanup();
		vi.mocked(stageImport).mockReset();
	});
	it.each([
		[
			new File(["text"], "trades.pdf", { type: "application/pdf" }),
			"JotTrade cannot read this type of file. Choose a .csv file, or a MetaTrader 5 report as .xlsx or .html.",
		],
		[
			new File([], "trades.csv", { type: "text/csv" }),
			"This file is empty. Export it again.",
		],
		[
			new File(["x".repeat(5 * 1024 * 1024 + 1)], "trades.csv", {
				type: "text/csv",
			}),
			"This file is larger than 5 MB. Download a shorter date range, then import each file.",
		],
	])("explains a rejected file %#", async (file, message) => {
		upload(file);
		expect((await screen.findByRole("alert")).textContent).toBe(message);
		expect(stageImport).not.toHaveBeenCalled();
	});
	it("keeps a file that is selected before the confirmation, then reads it", async () => {
		vi.mocked(stageImport).mockRejectedValueOnce(Error("Stop here."));
		const file = new File(["opening_time_utc\n"], "trades.csv", {
			type: "text/csv",
		});
		selectFile(Object.assign(file, { text: async () => "opening_time_utc\n" }));
		expect(
			await screen.findByText(/^trades\.csv is selected\. To continue/),
		).toBeTruthy();
		expect(stageImport).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("checkbox"));
		await screen.findByRole("alert");
		expect(stageImport).toHaveBeenCalledExactlyOnceWith({
			data: expect.objectContaining({
				portfolioId: 1,
				fileName: "trades.csv",
				sourceCurrency: "USD",
			}),
		});
	});
	it("asks for the confirmation again when the currency changes", async () => {
		vi.mocked(stageImport).mockRejectedValueOnce(Error("Stop here."));
		const file = new File(["opening_time_utc\n"], "trades.csv", {
			type: "text/csv",
		});
		selectFile(Object.assign(file, { text: async () => "opening_time_utc\n" }));
		await screen.findByText(/^trades\.csv is selected/);
		fireEvent.change(screen.getByLabelText("Source money currency"), {
			target: { value: "eur" },
		});
		expect(stageImport).not.toHaveBeenCalled();
		fireEvent.click(screen.getByRole("checkbox"));
		await screen.findByRole("alert");
		expect(stageImport).toHaveBeenCalledExactlyOnceWith({
			data: expect.objectContaining({ sourceCurrency: "EUR" }),
		});
	});
	it("says that nothing was imported when the stage fails", async () => {
		vi.mocked(stageImport).mockRejectedValueOnce(
			Error("This CSV has no records."),
		);
		const file = new File(["opening_time_utc\n"], "trades.csv", {
			type: "text/csv",
		});
		upload(Object.assign(file, { text: async () => "opening_time_utc\n" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"This CSV has no records. Nothing was imported.",
		);
	});
});

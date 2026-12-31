// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportBatchZone } from "@/components/journal/import-batch-zone";
import { ImportKind } from "@/lib/import-batch";
import { MT5_FORMAT } from "@/lib/mt5-format";
import { stageImport } from "@/server/importActions";
import { getImportFormats } from "@/server/importFormatActions";
import { ENGLISH, excelReport, htmlReport, reportRows } from "./mt5-fixture";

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

function chooseFile(bytes: Uint8Array, name: string, kind?: ImportKind) {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<ImportBatchZone kind={kind} />
		</QueryClientProvider>,
	);
	fireEvent.click(screen.getByRole("checkbox"));
	const input = document.querySelector('input[type="file"]');
	if (!input) throw Error("File input not found.");
	const copy = new Uint8Array(bytes);
	const file = new File([copy], name);
	fireEvent.change(input, {
		target: {
			files: [Object.assign(file, { arrayBuffer: async () => copy.buffer })],
		},
	});
}
const check = () =>
	screen.getByRole<HTMLButtonElement>("button", { name: "Check the trades" });
const zone = () =>
	screen.getByLabelText<HTMLSelectElement>(/Time zone of the broker's server/);

describe("the step for a MetaTrader 5 report", () => {
	afterEach(() => {
		cleanup();
		vi.mocked(stageImport).mockReset();
		vi.mocked(getImportFormats).mockResolvedValue([]);
	});

	it("names the report, and asks only for the time zone of the server", async () => {
		vi.mocked(stageImport).mockRejectedValueOnce(Error("Stop here."));
		chooseFile(excelReport(), "ReportHistory.xlsx");
		await screen.findByRole("form", { name: "MetaTrader 5 report" });
		expect(
			screen.getByText(
				"ReportHistory.xlsx is a MetaTrader 5 report from Invented-Server. It has 3 closed positions and 2 open positions, and they go to Account A.",
			),
		).toBeTruthy();
		expect(screen.getByText(/1 entry is not a trade/)).toBeTruthy();
		expect(zone().value).toBe("");
		expect(check().disabled).toBe(true);
		fireEvent.change(zone(), { target: { value: "Europe/Athens" } });
		expect(screen.getByText(/0.01 of 0.04 is closed/)).toBeTruthy();
		fireEvent.click(check());
		await screen.findByRole("alert");
		expect(stageImport).toHaveBeenCalledExactlyOnceWith({
			data: expect.objectContaining({
				kind: ImportKind.Trades,
				matched: expect.objectContaining({
					name: "MetaTrader 5, Invented-Server",
					format: expect.objectContaining({
						platform: "mt5",
						timeZone: "Europe/Athens",
					}),
				}),
			}),
		});
	});

	it("starts with the answer for the same server", async () => {
		vi.mocked(getImportFormats).mockResolvedValue([
			{
				id: 1,
				name: "MetaTrader 5, Invented-Server",
				format: { ...MT5_FORMAT, timeZone: "Europe/Athens" },
			},
		]);
		chooseFile(htmlReport(), "ReportHistory.html");
		await screen.findByRole("form", { name: "MetaTrader 5 report" });
		expect(zone().value).toBe("Europe/Athens");
		expect(check().disabled).toBe(false);
	});

	it("opens the matching step when the report has other columns", async () => {
		const positions = ENGLISH.positions.replace("Swap", "Rollover");
		chooseFile(
			excelReport(reportRows(undefined, { ...ENGLISH, positions })),
			"ReportHistory.xlsx",
		);
		await screen.findByRole("form", { name: "Match the columns" });
		expect(
			screen.getByText(/does not know the columns of this MetaTrader 5 report/),
		).toBeTruthy();
	});

	it.each([
		[
			"another currency",
			htmlReport(reportRows(undefined, undefined, "EUR")),
			"report.html",
			"This report is in EUR, and the import is in USD.",
		],
		[
			"another page",
			new TextEncoder().encode("<p>Hello</p>"),
			"page.htm",
			"This file is not a history report of MetaTrader 5.",
		],
	])("explains %s", async (_, bytes, name, message) => {
		chooseFile(bytes, name);
		expect((await screen.findByRole("alert")).textContent).toContain(message);
		expect(stageImport).not.toHaveBeenCalled();
	});

	it("takes no report for the adjustments", async () => {
		chooseFile(excelReport(), "ReportHistory.xlsx", ImportKind.Adjustments);
		expect((await screen.findByRole("alert")).textContent).toBe(
			"This file is not a CSV. Choose a .csv file.",
		);
	});
});

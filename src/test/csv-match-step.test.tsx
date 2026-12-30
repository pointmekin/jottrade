// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	within,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportBatchZone } from "@/components/journal/import-batch-zone";
import { HiddenAmountsContext } from "@/hooks/use-money";
import { type CsvFormat, DateOrder } from "@/lib/csv-format";
import { guessFormat } from "@/lib/csv-guess";
import { stageImport } from "@/server/importActions";
import { getImportFormats } from "@/server/importFormatActions";
import { COMMA_CSV, openTable, SEMICOLON_CSV } from "./csv-fixture";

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

async function openFile(csv: string, isHidden = false) {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<HiddenAmountsContext value={isHidden}>
				<ImportBatchZone />
			</HiddenAmountsContext>
		</QueryClientProvider>,
	);
	fireEvent.click(screen.getByRole("checkbox"));
	const input = document.querySelector('input[type="file"]');
	if (!input) throw Error("File input not found.");
	const file = new File([csv], "broker.csv", { type: "text/csv" });
	fireEvent.change(input, {
		target: { files: [Object.assign(file, { text: async () => csv })] },
	});
	await screen.findByRole("form", { name: "Match the columns" });
}
const choose = (label: RegExp, value: string) =>
	fireEvent.change(screen.getByLabelText(label), { target: { value } });
const check = () =>
	screen.getByRole<HTMLButtonElement>("button", { name: "Check the trades" });
const saveAs = (name: string, format: CsvFormat) =>
	vi.mocked(getImportFormats).mockResolvedValue([{ id: 1, name, format }]);

describe("the step that matches the columns", () => {
	afterEach(() => {
		cleanup();
		vi.mocked(stageImport).mockReset();
		vi.mocked(getImportFormats).mockResolvedValue([]);
	});

	it("names what is missing, and does not continue", async () => {
		await openFile(COMMA_CSV);
		expect(screen.getByText("Still needed: Time zone.")).toBeTruthy();
		expect(check().disabled).toBe(true);
		choose(/Time zone of the file/, "Europe/Berlin");
		expect(check().disabled).toBe(false);
		choose(/^Size/, "");
		expect(screen.getByText(/Still needed: Size/)).toBeTruthy();
		expect(check().disabled).toBe(true);
		expect(stageImport).not.toHaveBeenCalled();
	});

	it("asks what 03/04/2026 is, and shows both days", async () => {
		const csv = COMMA_CSV.replaceAll("2026-04-13", "03/04/2026").replaceAll(
			"2026-04-14",
			"04/04/2026",
		);
		await openFile(csv);
		const question = screen.getByLabelText<HTMLSelectElement>(
			/What is 03\/04\/2026\?/,
		);
		expect([...question.options].map(({ text }) => text)).toEqual([
			"Choose…",
			"3 April 2026",
			"4 March 2026",
		]);
		choose(/Time zone/, "UTC");
		expect(check().disabled).toBe(true);
		choose(/What is 03/, DateOrder.DayFirst);
		expect(check().disabled).toBe(false);
		expect(screen.getByText(/Apr 3, 2026/)).toBeTruthy();
	});

	it("starts with the saved matching of a file with the same columns", async () => {
		const { table } = openTable(COMMA_CSV);
		saveAs("My broker", { ...guessFormat(table), timeZone: "Asia/Tokyo" });
		await openFile(COMMA_CSV);
		expect(
			screen.getByText(/your matching “My broker”, with times in Asia\/Tokyo/),
		).toBeTruthy();
		expect(check().disabled).toBe(false);
		fireEvent.click(check());
		await vi.waitFor(() => expect(stageImport).toHaveBeenCalledOnce());
		expect(vi.mocked(stageImport).mock.calls[0][0]?.data).toMatchObject({
			matched: { name: "My broker", format: { timeZone: "Asia/Tokyo" } },
		});
	});

	it("does not let another file take the name of a matching", async () => {
		const { table } = openTable(COMMA_CSV);
		saveAs("My broker", { ...guessFormat(table), timeZone: "UTC" });
		await openFile(SEMICOLON_CSV);
		choose(/Time zone/, "UTC");
		expect(check().disabled).toBe(false);
		fireEvent.change(screen.getByLabelText("Save this matching as"), {
			target: { value: "My broker" },
		});
		expect(screen.getByText(/a matching with this name/)).toBeTruthy();
		expect(check().disabled).toBe(true);
	});

	it.each([
		{ isHidden: false, results: ["+$50.00", "-$210.00"] },
		{ isHidden: true, results: ["+••••", "-••••"] },
	])(
		"shows the cells of the file, and the results that it reads as $results",
		async ({ isHidden, results }) => {
			await openFile(COMMA_CSV, isHidden);
			choose(/Time zone/, "UTC");
			expect(screen.getByText("50.00, -210.00")).toBeTruthy();
			const firstRows = screen.getByRole("region", { name: "The first rows" });
			for (const result of results)
				expect(within(firstRows).getByText(result)).toBeTruthy();
			if (isHidden) expect(firstRows.textContent).not.toMatch(/50\.00|210\.00/);
			expect(firstRows.textContent).toContain("1.1050");
		},
	);

	it("says that fills are fills, and does not continue", async () => {
		await openFile(
			"Symbol,Side,Qty,Time,Price\nEURUSD,Buy,1,2026-04-13 09:00,1.1",
		);
		choose(/Time zone/, "UTC");
		choose(/One row is/, "fills");
		expect(screen.getByRole("alert").textContent).toMatch(
			/cannot put fills together/,
		);
		expect(check().disabled).toBe(true);
	});
});

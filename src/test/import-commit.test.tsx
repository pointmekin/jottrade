// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ImportBatchZone } from "@/components/journal/import-batch-zone";
import {
	ImportKind,
	type ImportReceipt,
	type ImportReceiptHead,
} from "@/lib/import-batch";
import { summarizeImport } from "@/lib/import-reconciliation";
import { commitImport } from "@/server/importActions";

vi.mock("@tanstack/react-router", () => ({
	Link: ({ children, to }: { children: ReactNode; to: string }) => (
		<a href={to}>{children}</a>
	),
	useNavigate: () => vi.fn(),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ accounts: [{ id: 1, name: "Account A" }] }),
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

const head: ImportReceiptHead = {
	id: "fixture-batch",
	revision: 0,
	portfolioId: 1,
	sourceCurrency: "USD",
	fileName: "synthetic.csv",
	kind: ImportKind.Trades,
	state: "staged",
	summary: summarizeImport([]),
	createdAt: "2026-09-01T00:00:00.000Z",
	expiresAt: "2026-09-08T00:00:00.000Z",
};
const staged: ImportReceipt = { ...head, rows: [], outcomes: [] };
const applied: ImportReceiptHead = {
	...head,
	state: "applied",
	revision: 1,
	summary: { ...head.summary, rows: 2, accountDelta: "102.6" },
};

describe("applying an import", () => {
	afterEach(cleanup);
	it("keeps the preview after a lost connection, then shows the result of the retry", async () => {
		vi.mocked(commitImport)
			.mockRejectedValueOnce(new TypeError("Failed to fetch"))
			.mockResolvedValueOnce(
				applied as Awaited<ReturnType<typeof commitImport>>,
			);
		render(
			<QueryClientProvider client={new QueryClient()}>
				<ImportBatchZone kind={ImportKind.Trades} initialBatch={staged} />
			</QueryClientProvider>,
		);
		fireEvent.click(screen.getByRole("button", { name: "Apply import" }));
		expect((await screen.findByRole("alert")).textContent).toBe(
			"Failed to fetch Your preview remains available for repair or retry.",
		);

		fireEvent.click(screen.getByRole("button", { name: "Apply import" }));
		expect(await screen.findByText(/Applied 2 source records\./)).toBeTruthy();
		expect(screen.queryByRole("button", { name: "Apply import" })).toBeNull();
		expect(vi.mocked(commitImport).mock.calls[1]).toEqual(
			vi.mocked(commitImport).mock.calls[0],
		);
		expect(toast.success).toHaveBeenCalledWith(
			"Import applied. Account change +$102.60 USD.",
			expect.anything(),
		);
	});
});

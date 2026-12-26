// @vitest-environment jsdom
import {
	act,
	cleanup,
	fireEvent,
	render,
	screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StatementGuide } from "@/components/journal/statement-guide";
import { StatementPreview } from "@/components/journal/statement-preview";
import {
	ImportAction,
	ImportKind,
	type ImportPreviewRow,
	type ImportReceipt,
} from "@/lib/import-batch";
import type { ExistingImportRecord } from "@/lib/import-matching";
import { parseImportSource } from "@/lib/import-source";
import { matchStatementRows } from "@/lib/statement-match";
import { CLOSED_ROWS, readStatement } from "./statement-fixture";

vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ accounts: [{ id: 7, name: "Exness USD" }] }),
}));

async function rowsOf(statement = readStatement()) {
	const parse = (kind: ImportKind, rows: Record<string, string>[]) =>
		parseImportSource("user", 7, kind, "USD", rows, Object.keys(rows[0]));
	const rows = [
		...(await parse(ImportKind.Trades, statement.trades)),
		...(await parse(ImportKind.Adjustments, statement.entries)),
	];
	return rows.map((row, index) => ({ ...row, rowNumber: index + 2 }));
}
const existing = (
	row: ImportPreviewRow,
	id: number,
	patch: Record<string, unknown>,
	importHash: string | null = "old",
) =>
	({
		id,
		revision: 0,
		importHash,
		notes: null,
		isGroupedLeg: false,
		reason: "",
		initialRiskAmount: null,
		initialRiskSnapshot: null,
		snapshot: { ...row.record, ...patch },
	}) as ExistingImportRecord;

afterEach(() => {
	cleanup();
	vi.useRealTimers();
});

describe("the records of a statement against the journal", () => {
	it("corrects one recorded trade that has other figures", async () => {
		const rows = await rowsOf();
		const [match] = matchStatementRows(
			rows,
			[existing(rows[0], 40, { netPnl: "3.00" })],
			[],
		);
		expect(match).toMatchObject({
			action: ImportAction.Correct,
			targetId: 40,
		});
	});

	it("asks about a trade that is in the journal only in part", async () => {
		const rows = await rowsOf();
		const part = { quantity: "0.05", netPnl: "300" };
		const matches = matchStatementRows(
			rows,
			[existing(rows[1], 41, part), existing(rows[1], 42, part)],
			[],
		);
		expect(matches[1].action).toBe(ImportAction.Ambiguous);
		expect(matches[0].action).toBe(ImportAction.Insert);
	});

	it("finds a synced dividend, whose symbol has the suffix of the account", async () => {
		const rows = await rowsOf();
		const dividend = rows[3];
		const synced = existing(dividend, 60, {
			brokerSource: "exness-sync",
			brokerAdjustment: { symbol: "US500m" },
		});
		const matches = matchStatementRows(rows, [synced], []);
		expect(matches.map(({ action }) => action)).toEqual([
			ImportAction.Insert,
			ImportAction.Insert,
			ImportAction.Insert,
			ImportAction.Duplicate,
			ImportAction.Insert,
		]);
	});

	it("uses a record that the trader added for one row only", async () => {
		const rows = await rowsOf();
		const deposit = rows[2];
		const twice = [deposit, { ...deposit, rowNumber: 9, fingerprint: "b" }];
		const matches = matchStatementRows(
			twice,
			[
				existing(
					deposit,
					50,
					{ brokerSource: null, brokerAdjustment: null },
					null,
				),
			],
			[],
		);
		expect(matches.map(({ action }) => action)).toEqual([
			ImportAction.Ambiguous,
			ImportAction.Insert,
		]);
	});

	it("does not add a removed record again on a guess", async () => {
		const rows = await rowsOf();
		const [match] = matchStatementRows(
			[rows[2]],
			[
				existing(
					rows[2],
					50,
					{ brokerSource: null, brokerAdjustment: null },
					null,
				),
			],
			[
				{
					fingerprint: rows[2].fingerprint ?? "",
					state: "undone",
					recordId: null,
				} as never,
			],
		);
		expect(match.action).toBe(ImportAction.Ambiguous);
		expect(match.reason).toContain("removed");
	});
});

describe("the preview of a statement", () => {
	const show = async (
		statement = readStatement(),
		change = (rows: ImportPreviewRow[]) => rows,
	) => {
		const onConfirm = vi.fn();
		const batch = {
			id: "batch",
			portfolioId: 7,
			rows: change(await rowsOf(statement)),
		} as ImportReceipt;
		render(
			<StatementPreview
				staged={{ statement, batch, balanceBefore: 0 }}
				isSaving={false}
				onCancel={vi.fn()}
				onConfirm={onConfirm}
				onDone={vi.fn()}
			/>,
		);
		return onConfirm;
	};

	it("shows that the balance agrees with Exness", async () => {
		const onConfirm = await show();
		expect(screen.getByText("The balances match.")).toBeTruthy();
		expect(
			screen.getByText(/Not imported: 1 open trade and 1 cancelled order\./),
		).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Import 5 records" }));
		expect(onConfirm).toHaveBeenCalledWith([]);
	});

	it("asks for an earlier start date when money is missing", async () => {
		await show(readStatement({ closed: CLOSED_ROWS.slice(1) }));
		expect(
			screen.getByText(/do not explain \$1,000\.00 of its balance/),
		).toBeTruthy();
	});

	it("skips a record that needs a decision until the trader adds it", async () => {
		const onConfirm = await show(readStatement(), ([first, ...rest]) => [
			{ ...first, action: ImportAction.Ambiguous, reason: "Looks the same." },
			...rest,
		]);
		expect(
			screen.getByRole("button", { name: "Import 4 records" }),
		).toBeTruthy();
		fireEvent.click(screen.getByRole("radio", { name: "Add" }));
		fireEvent.click(screen.getByRole("button", { name: "Import 5 records" }));
		expect(onConfirm).toHaveBeenCalledWith([
			{ rowNumber: 2, action: ImportAction.Insert },
		]);
	});
});

describe("the guide to the statement", () => {
	const setReducedMotion = (matches: boolean) => {
		window.matchMedia = vi.fn(() => ({ matches })) as never;
	};
	const shownStep = () => screen.getByRole("img").getAttribute("aria-label");
	beforeEach(() => vi.useFakeTimers());

	it("plays the steps until the trader chooses one", () => {
		setReducedMotion(false);
		render(<StatementGuide />);
		expect(shownStep()).toContain("Open My accounts");
		act(() => vi.advanceTimersByTime(4_000));
		expect(shownStep()).toBe("Press Statements");
		fireEvent.click(screen.getByRole("button", { name: /Press Download$/ }));
		act(() => vi.advanceTimersByTime(20_000));
		expect(shownStep()).toBe("Press Download");
	});

	it("does not play with reduced motion", () => {
		setReducedMotion(true);
		render(<StatementGuide />);
		act(() => vi.advanceTimersByTime(20_000));
		expect(shownStep()).toContain("Open My accounts");
		expect(screen.getByRole("button", { name: "Play the steps" })).toBeTruthy();
	});
});

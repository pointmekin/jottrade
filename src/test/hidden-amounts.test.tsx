// @vitest-environment jsdom

import { readdirSync, readFileSync } from "node:fs";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ShowAmountsButton } from "@/components/hidden-amounts";
import { HiddenAmountsContext, useMoney } from "@/hooks/use-money";
import { matchCommands } from "@/lib/commands/matcher";
import { IntentType } from "@/lib/commands/types";
import { HIDDEN_MONEY, SHOWN_MONEY } from "@/lib/currency";
import { useHiddenAmountsStore } from "@/lib/hidden-amounts-store";

vi.mock("sonner", () => ({ toast: { dismiss: vi.fn() } }));

const signed = { signed: true };

describe("a hidden amount", () => {
	it("has the same width for each size and currency", () => {
		for (const [value, currency] of [
			[0, "USD"],
			[7, "JPY"],
			[1_234_567.89, "EUR"],
		] as const)
			expect(HIDDEN_MONEY.formatMoney(value, currency)).toBe("••••");
		expect(HIDDEN_MONEY.formatMoneyWithCode(1234.5, "EUR")).toBe("•••• EUR");
	});

	it("keeps the sign that the shown amount has", () => {
		for (const [value, options] of [
			[12, signed],
			[-1234, signed],
			[-1234, undefined],
		] as const)
			expect(HIDDEN_MONEY.formatMoney(value, "USD", options)[0]).toBe(
				SHOWN_MONEY.formatMoney(value, "USD", options)[0],
			);
	});
});

function Amount() {
	return <p>{useMoney().formatMoney(12.5, "USD")}</p>;
}

function App() {
	const isHidden = useHiddenAmountsStore((state) => state.isHidden);
	return (
		<>
			<HiddenAmountsContext value={isHidden}>
				<Amount />
				<ShowAmountsButton />
			</HiddenAmountsContext>
			<section aria-label="Public">
				<Amount />
			</section>
		</>
	);
}

describe("the switch", () => {
	beforeEach(() => {
		localStorage.clear();
		useHiddenAmountsStore.setState({ isHidden: false });
	});

	it("changes a mounted amount in the app only, and one press shows it again", () => {
		render(<App />);
		expect(screen.queryByRole("button")).toBeNull();
		act(() => useHiddenAmountsStore.getState().setIsHidden(true));
		expect(screen.getByText("••••")).toBeTruthy();
		expect(screen.getByRole("region").textContent).toBe("$12.50");
		expect(toast.dismiss).toHaveBeenCalledOnce();

		fireEvent.click(screen.getByRole("button", { name: "Show amounts" }));
		expect(screen.queryByText("••••")).toBeNull();
	});

	it("has a command in Find or ask for each direction", () => {
		expect(matchCommands("hide amounts")[0].intent).toEqual({
			type: IntentType.Amounts,
			isHidden: true,
		});
		expect(matchCommands("show amounts")[0].intent).toEqual({
			type: IntentType.Amounts,
			isHidden: false,
		});
	});
});

/** The landing page and the page for AI tools show invented trades, and the rename dialog shows an example. */
const MAY_FORMAT =
	/^components\/(landing\/|ai\/(flow-picture|ask-examples)|account\/currency-rename-dialog)/;
const RAW_FORMAT =
	/import (?!type)[^;]*\b(?<!type )formatMoney(WithCode)?\b[^;]*from "[^"]*\/currency"|style: "currency"/;

it("no screen formats an amount without the switch", () => {
	const root = "src/";
	const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
		(file) =>
			/^(components|hooks|lib|routes)\/.*\.tsx?$/.test(file) &&
			file !== "lib/currency.ts" &&
			!MAY_FORMAT.test(file),
	);
	expect(files.length).toBeGreaterThan(300);
	expect(
		files.filter((file) =>
			RAW_FORMAT.test(readFileSync(`${root}${file}`, "utf8")),
		),
	).toEqual([]);
});

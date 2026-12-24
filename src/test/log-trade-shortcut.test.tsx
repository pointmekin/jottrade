// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useLogTradeShortcut } from "@/hooks/use-log-trade-shortcut";

const onLogTrade = vi.fn();

function Page({ children }: { children?: React.ReactNode }) {
	useLogTradeShortcut(onLogTrade);
	return (
		<>
			<button type="button">Page button</button>
			{children}
		</>
	);
}

afterEach(() => vi.clearAllMocks());

describe("N opens Log trade", () => {
	it("works from the page and from a button", () => {
		render(<Page />);
		fireEvent.keyDown(document.body, { key: "n" });
		fireEvent.keyDown(screen.getByRole("button"), { key: "N" });
		expect(onLogTrade).toHaveBeenCalledTimes(2);
	});

	it("does nothing while a field has focus", () => {
		render(
			<Page>
				<input aria-label="field" />
				<textarea aria-label="field" />
				<select aria-label="field" />
				{/* biome-ignore lint/a11y/useSemanticElements: an editor is not an input */}
				<div
					role="textbox"
					tabIndex={0}
					aria-label="field"
					contentEditable
					suppressContentEditableWarning
				>
					<b>text</b>
				</div>
			</Page>,
		);
		for (const field of screen.getAllByLabelText("field"))
			fireEvent.keyDown(field, { key: "n" });
		fireEvent.keyDown(screen.getByText("text"), { key: "n" });
		expect(onLogTrade).not.toHaveBeenCalled();
	});

	it.each(["dialog", "alertdialog", "menu", "listbox"])(
		"does nothing while a %s is open",
		(role) => {
			render(
				<Page>
					<div role={role} />
				</Page>,
			);
			fireEvent.keyDown(document.body, { key: "n" });
			expect(onLogTrade).not.toHaveBeenCalled();
		},
	);

	it.each([
		{ metaKey: true },
		{ ctrlKey: true },
		{ altKey: true },
		{ repeat: true },
	])("leaves other shortcuts alone: %o", (init) => {
		render(<Page />);
		fireEvent.keyDown(document.body, { key: "n", ...init });
		expect(onLogTrade).not.toHaveBeenCalled();
	});
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText } from "@/lib/copy-text";

/** jsdom has no execCommand and no navigator.clipboard, as a plain HTTP page. */
function stubCopyCommand(isAllowed: boolean) {
	const setData = vi.fn();
	document.execCommand = vi.fn(() => {
		const event = new Event("copy", { bubbles: true, cancelable: true });
		if (isAllowed)
			document.dispatchEvent(
				Object.assign(event, { clipboardData: { setData } }),
			);
		return isAllowed;
	});
	return setData;
}

afterEach(() => vi.unstubAllGlobals());

describe("copyText", () => {
	it("copies without navigator.clipboard and leaves nothing in the page", async () => {
		const setData = stubCopyCommand(true);
		await copyText("line 1\nline 2");
		expect(setData).toHaveBeenCalledWith("text/plain", "line 1\nline 2");
		expect(document.body.innerHTML).toBe("");
	});

	it("fails when the browser refuses, so the page can say so", async () => {
		stubCopyCommand(false);
		await expect(copyText("text")).rejects.toThrow("Could not copy.");
		expect(document.body.innerHTML).toBe("");
	});
});

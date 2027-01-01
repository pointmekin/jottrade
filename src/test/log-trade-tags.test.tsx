// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { useForm } from "react-hook-form";
import { afterEach, expect, it, vi } from "vitest";
import { LogTradeTags } from "@/components/journal/log-trade-tags";
import type { TradeCaptureValues } from "@/lib/trade-capture";

const NEWS = { id: 1, name: "News", color: "gray" };
const TREND = { id: 2, name: "Trend", color: "gray" };
const picker = vi.hoisted(() => ({
	onSelect: (_tag: { id: number }) => {},
}));
vi.mock("@/hooks/use-tags", () => ({
	useTags: () => ({ data: [NEWS, TREND] }),
}));
vi.mock("@/components/tags/tag-picker", () => ({
	TagPicker: (props: typeof picker) => {
		picker.onSelect = props.onSelect;
		return null;
	},
}));
afterEach(cleanup);

function Fields() {
	return <LogTradeTags form={useForm<TradeCaptureValues>()} />;
}

it("keeps a tag that was chosen while the server made another one", () => {
	render(<Fields />);
	// The picker calls this one when the server answers.
	const whenMade = picker.onSelect;
	act(() => picker.onSelect(TREND));
	act(() => whenMade(NEWS));
	expect(screen.getByText("Trend")).toBeTruthy();
	expect(screen.getByText("News")).toBeTruthy();
});

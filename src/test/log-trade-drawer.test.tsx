// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LogTradeDrawer } from "@/components/journal/log-trade-drawer";

vi.mock("@/server/tradeTemplateActions", () => ({
	getTradeTemplates: async () => [],
}));
vi.mock("@/server/tagActions", () => ({ getTags: async () => [] }));
vi.mock("@/hooks/use-accounts", () => ({
	useAccounts: () => ({ activeAccount: { id: 7 } }),
}));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => false }));
vi.mock("@/hooks/use-trade-draft", () => ({ useHasTradeDraft: () => false }));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: null }) },
}));
// The real panel keeps its content for the closing animation, which jsdom does not run.
vi.mock("@/components/ui/drawer", () => {
	const Pass = ({ children }: { children: ReactNode }) => <>{children}</>;
	return {
		Drawer: ({ open, children }: { open: boolean; children: ReactNode }) => (
			<section aria-label={open ? "Open" : "Closing"}>{children}</section>
		),
		DrawerClose: Pass,
		DrawerContent: Pass,
		DrawerTitle: Pass,
		DrawerTrigger: Pass,
	};
});
vi.mock("@/components/journal/TradeEntryForm", async () => {
	const { useState } = await import("react");
	return {
		TradeEntryForm: ({ onSuccess }: { onSuccess: () => void }) => {
			const [isSaved, setIsSaved] = useState(false);
			const save = () => {
				setIsSaved(true);
				onSuccess();
			};
			return (
				<button type="button" disabled={isSaved} onClick={save}>
					Save
				</button>
			);
		},
	};
});

const save = () =>
	screen.getByRole<HTMLButtonElement>("button", { name: "Save" });

afterEach(cleanup);

describe("a link that opens Log trade", () => {
	it("starts a new form after a save, while the saved one still closes", () => {
		const { rerender } = render(<LogTradeDrawer defaultOpen />);
		fireEvent.click(save());
		rerender(<LogTradeDrawer defaultOpen={false} />);
		expect(screen.getByRole("region", { name: "Closing" })).toBeTruthy();
		expect(save().disabled).toBe(true);
		rerender(<LogTradeDrawer defaultOpen />);
		expect(screen.getByRole("region", { name: "Open" })).toBeTruthy();
		expect(save().disabled).toBe(false);
	});

	it("keeps the form of a panel that is already open", () => {
		const { rerender } = render(<LogTradeDrawer defaultOpen />);
		const form = save();
		rerender(<LogTradeDrawer defaultOpen={false} />);
		rerender(<LogTradeDrawer defaultOpen />);
		expect(save()).toBe(form);
	});
});

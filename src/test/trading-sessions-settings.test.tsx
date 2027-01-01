// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionsChanged } from "@/components/insights/sessions-changed";
import { TradingSessionsSettings } from "@/components/settings/trading-sessions-settings";
import { DEFAULT_SESSIONS, type SessionWindow } from "@/lib/trading-session";
import {
	dismissSessionChange,
	getTradingSessions,
	saveTradingSessions,
} from "@/server/tradingSessionActions";

vi.mock("@/server/tradingSessionActions", () => ({
	getTradingSessions: vi.fn(),
	saveTradingSessions: vi.fn(),
	dismissSessionChange: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => import("./router-mock"));
vi.mock("sonner", () => ({ toast: { success: vi.fn() } }));

const show = (isChangeUnseen: boolean, page: "settings" | "notice") => {
	vi.mocked(getTradingSessions).mockResolvedValue({
		sessions: DEFAULT_SESSIONS,
		isChangeUnseen,
	});
	return render(
		<QueryClientProvider client={new QueryClient()}>
			{page === "settings" ? <TradingSessionsSettings /> : <SessionsChanged />}
		</QueryClientProvider>,
	);
};
const save = () =>
	fireEvent.click(screen.getByRole("button", { name: /^Sav/ }));
const type = (label: string, index: number, value: string) =>
	fireEvent.change(screen.getAllByLabelText(label)[index], {
		target: { value },
	});

beforeEach(() => {
	vi.clearAllMocks();
	vi.mocked(saveTradingSessions).mockImplementation(
		async ({ data }) => ({ ...data, isChangeUnseen: false }) as never,
	);
	vi.mocked(dismissSessionChange).mockResolvedValue({ success: true });
});

describe("Trading sessions in Settings", () => {
	it("saves a new session one time after a double click", async () => {
		let finish = () => {};
		vi.mocked(saveTradingSessions).mockImplementation(
			(({ data }: { data: { sessions: SessionWindow[] } }) =>
				new Promise((resolve) => {
					finish = () => resolve({ ...data, isChangeUnseen: false });
				})) as never,
		);
		show(false, "settings");
		await screen.findByDisplayValue("Asia");
		fireEvent.click(screen.getByRole("button", { name: "Add session" }));
		type("Name", 3, "Close");
		type("Starts", 3, "17:00");
		type("Ends", 3, "18:30");
		expect(screen.getAllByLabelText("Clock of")[3]).toHaveProperty(
			"value",
			"America/New_York",
		);
		save();
		await waitFor(() =>
			expect(screen.getByRole("button", { name: "Saving…" })).toHaveProperty(
				"disabled",
				true,
			),
		);
		save();
		finish();
		await screen.findByRole("button", { name: "Save sessions" });
		expect(saveTradingSessions).toHaveBeenCalledTimes(1);
		const [[{ data }]] = vi.mocked(saveTradingSessions).mock.calls;
		expect(data.sessions).toHaveLength(4);
		expect(data.sessions.at(-1)).toMatchObject({
			name: "Close",
			startsAt: "17:00",
			endsAt: "18:30",
			timeZone: "America/New_York",
		});
	});

	it("refuses an overlap next to the session, and accepts the repair", async () => {
		show(false, "settings");
		await screen.findByDisplayValue("Asia");
		type("Ends", 1, "13:00");
		save();
		expect(screen.getByRole("alert").textContent).toMatch(
			/^London and New York overlap in some weeks/,
		);
		expect(saveTradingSessions).not.toHaveBeenCalled();
		type("Ends", 1, "12:00");
		expect(screen.queryByRole("alert")).toBeNull();
		save();
		await waitFor(() => expect(saveTradingSessions).toHaveBeenCalled());
	});

	it("keeps one session, and fills in the JotTrade sessions again", async () => {
		show(false, "settings");
		await screen.findByDisplayValue("Asia");
		fireEvent.click(screen.getByRole("button", { name: "Remove Asia" }));
		fireEvent.click(screen.getByRole("button", { name: "Remove London" }));
		expect(
			screen.getByRole("button", { name: "Remove New York" }),
		).toHaveProperty("disabled", true);
		fireEvent.click(
			screen.getByRole("button", { name: "Fill in the JotTrade sessions" }),
		);
		expect(screen.getAllByLabelText("Name")).toHaveLength(3);
	});
});

describe("the message that the sessions changed", () => {
	it("gives the old and the new times until the trader presses Got it", async () => {
		show(true, "notice");
		await screen.findByText(
			/Now: Asia 09:00 to 16:00 in Tokyo, London 08:00 to 12:00 in London, New York 08:00 to 17:00 in New York/,
		);
		expect(screen.getByText(/London 08:00 to 13:00/)).toBeTruthy();
		fireEvent.click(screen.getByRole("button", { name: "Got it" }));
		await waitFor(() => expect(screen.queryByRole("region")).toBeNull());
	});

	it("shows nothing to a new trader", async () => {
		const { container } = show(false, "notice");
		await waitFor(() => expect(getTradingSessions).toHaveBeenCalled());
		expect(container.innerHTML).toBe("");
	});
});

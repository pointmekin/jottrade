// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
	cleanup,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
	getReviewPreferences: vi.fn(),
	updateReviewPreferences: vi.fn(),
	getDayChangePreview: vi.fn(),
	clock: { timeZone: "", dayEndsAt: 0 },
}));

vi.mock("@/server/reviewPreferenceActions", () => mocks);
vi.mock("@tanstack/react-router", () => ({
	Link: ({ children }: { children: ReactNode }) => (
		<a href="/reviews">{children}</a>
	),
}));
vi.mock("@/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "alice" } } }) },
}));
vi.mock("@/hooks/use-day-clock", () => ({ useDayClock: () => mocks.clock }));

const { PreferenceForm } = await import("@/components/reviews/preference-form");
const { ReviewDayNotice } = await import(
	"@/components/reviews/review-day-notice"
);
const { DeviceTimeHint } = await import(
	"@/components/journal/device-time-hint"
);
const { EMPTY_REVIEW_FIELDS, ReviewKind, ReviewStatus } = await import(
	"@/lib/review"
);

const device = Intl.DateTimeFormat().resolvedOptions().timeZone;
const OTHER_ZONE = device === "Pacific/Auckland" ? "UTC" : "Pacific/Auckland";

function renderForm(
	saved: Partial<{ timezone: string | null; dayEndsAt: number }> = {},
) {
	render(
		<QueryClientProvider client={new QueryClient()}>
			<PreferenceForm
				portfolioId={1}
				timezone={device}
				weekStartsOn={1}
				dayEndsAt={0}
				{...saved}
			/>
		</QueryClientProvider>,
	);
}

const dayEnd = () => screen.getByLabelText("My trading day ends at");
const chooseHour = (hour: string) =>
	fireEvent.change(dayEnd(), { target: { value: hour } });
const save = () =>
	screen.getByRole<HTMLButtonElement>("button", {
		name: "Save review preferences",
	});

beforeEach(() => {
	mocks.getDayChangePreview.mockResolvedValue({
		trades: 40,
		movedTrades: 3,
		drafts: 1,
		finishedReviews: 2,
		rulesVersion: 4,
	});
	mocks.updateReviewPreferences.mockResolvedValue({ rulesVersion: 4 });
});
afterEach(() => {
	cleanup();
	vi.clearAllMocks();
});

describe("the setting of the end of the day", () => {
	it("starts at midnight, with an example and no list of changes", () => {
		renderForm();
		expect(dayEnd()).toHaveProperty("value", "0");
		expect(screen.getByText(/^A trade at 23:00 on /)).toBeTruthy();
		expect(screen.queryByRole("region", { name: "What changes" })).toBeNull();
	});

	it("names both dates for another hour, and says what changes before it saves", async () => {
		renderForm();
		chooseHour("5");
		expect(
			screen.getByText(/^A trade at 01:00 on .+ counts on .+\.$/),
		).toBeTruthy();
		const changes = screen.getByRole("region", { name: "What changes" });
		await waitFor(() =>
			expect(changes.textContent).toContain(
				"3 of 40 trades count on another day in Calendar, Trades and Insights.",
			),
		);
		expect(changes.textContent).toContain("Your trading rules get version 4");
		expect(changes.textContent).toContain("1 review draft uses the new day");
		expect(changes.textContent).toContain("2 finished reviews keep");
		expect(mocks.updateReviewPreferences).not.toHaveBeenCalled();

		fireEvent.click(save());
		await waitFor(() =>
			expect(mocks.updateReviewPreferences).toHaveBeenCalledWith({
				data: {
					portfolioId: 1,
					timezone: device,
					weekStartsOn: 1,
					dayEndsAt: 5,
				},
			}),
		);
	});

	it("says in which zone each page is, only when the two zones differ and the day ends at midnight", () => {
		renderForm({ timezone: OTHER_ZONE });
		const note = () => screen.queryByText(/use the time zone of this device/);
		expect(note()?.textContent).toContain(OTHER_ZONE);
		chooseHour("5");
		expect(note()).toBeNull();
		cleanup();
		renderForm();
		expect(note()).toBeNull();
	});

	it("does not send a day that the trader did not change, and sends its two parts together", async () => {
		renderForm({ dayEndsAt: 5 });
		fireEvent.change(screen.getByLabelText("Week starts on"), {
			target: { value: "0" },
		});
		fireEvent.click(save());
		await waitFor(() =>
			expect(mocks.updateReviewPreferences).toHaveBeenCalledWith({
				data: { portfolioId: 1, weekStartsOn: 0 },
			}),
		);
		fireEvent.change(screen.getByLabelText("IANA timezone"), {
			target: { value: OTHER_ZONE },
		});
		fireEvent.click(save());
		await waitFor(() =>
			expect(mocks.updateReviewPreferences).toHaveBeenLastCalledWith({
				data: {
					portfolioId: 1,
					weekStartsOn: 0,
					timezone: OTHER_ZONE,
					dayEndsAt: 5,
				},
			}),
		);
	});

	it.each(["", "+07:00", "Mars/Base"])(
		'does not save with the time zone "%s"',
		(zone) => {
			renderForm({ timezone: null });
			fireEvent.change(screen.getByLabelText("IANA timezone"), {
				target: { value: zone },
			});
			expect(save().disabled).toBe(true);
			expect(
				screen.getByText(/^Your trading day needs a time zone/),
			).toBeTruthy();
		},
	);
});

describe("a review with the day of before", () => {
	const MIDNIGHT = { timezoneSnapshot: "Asia/Bangkok", dayEndsAtSnapshot: 0 };
	const renderNotice = (
		period: object,
		accountDay = { timeZone: "Asia/Bangkok", dayEndsAt: 5 },
	) =>
		render(
			<ReviewDayNotice
				kind={ReviewKind.Daily}
				fields={{ ...EMPTY_REVIEW_FIELDS, lesson: "Slow down." }}
				review={
					{
						period: { resultSnapshot: null, ...MIDNIGHT, ...period },
						window: {
							periodStart: "2026-03-11",
							periodEndExclusive: "2026-03-12",
							timezoneSnapshot: "Asia/Bangkok",
							dayEndsAtSnapshot: 5,
						},
						accountDay,
						movedDays: [{ day: "2026-03-10", trades: 1 }],
					} as never
				}
			/>,
		);

	it("explains a draft, links to its other trades and copies its text", () => {
		const writeText = vi.fn().mockResolvedValue(undefined);
		vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
		renderNotice({ status: ReviewStatus.Draft });
		const notice = screen.getByRole("region", {
			name: "Your trading day changed",
		});
		expect(notice.textContent).toContain(
			"when your trading day ended at midnight Asia/Bangkok. It now ends at 05:00 Asia/Bangkok",
		);
		expect(notice.textContent).toContain("Your text is kept.");
		expect(screen.getByRole("link").textContent).toMatch(/Mar 10.*1 trade$/);
		fireEvent.click(screen.getByRole("button", { name: "Copy review text" }));
		expect(writeText.mock.calls[0][0]).toContain("Slow down.");
		vi.unstubAllGlobals();
	});

	it("says that a finished review keeps its day", () => {
		renderNotice({ status: ReviewStatus.Complete });
		expect(screen.getByText(/It keeps that day\./)).toBeTruthy();
		expect(screen.queryByRole("button")).toBeNull();
	});

	it("says nothing when the day is the same, or when both days end at midnight", () => {
		renderNotice(
			{ status: ReviewStatus.Draft },
			{ timeZone: "Asia/Bangkok", dayEndsAt: 0 },
		);
		renderNotice(
			{ status: ReviewStatus.Draft },
			{ timeZone: "Europe/London", dayEndsAt: 0 },
		);
		expect(document.body.textContent).toBe("");
	});
});

describe("the clock of a typed time", () => {
	it("is named only when the pages show another zone", () => {
		mocks.clock = { timeZone: device, dayEndsAt: 0 };
		render(<DeviceTimeHint />);
		expect(document.body.textContent).toBe("");
		mocks.clock = { timeZone: OTHER_ZONE, dayEndsAt: 5 };
		render(<DeviceTimeHint />);
		expect(screen.getByText(/^Time of this device/).textContent).toContain(
			OTHER_ZONE,
		);
	});
});

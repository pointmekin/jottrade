import { describe, expect, it } from "vitest";
import { analysisScopeSchema, toDateRange } from "@/lib/analysis-scope";
import { deviceClock } from "@/lib/trading-day";
import { describePeriod, PeriodPreset, resolvePeriod } from "../lib/period";

// A fixed clock keeps the preset windows deterministic.
const NOW = new Date(2025, 4, 15, 13, 30); // 15 May 2025, local time

const iso = (date: Date | null) => (date ? date.toISOString() : null);

describe("resolvePeriod", () => {
	it("leaves both bounds open for all time", () => {
		expect(
			resolvePeriod({ preset: PeriodPreset.All }, deviceClock(), NOW),
		).toEqual({
			from: null,
			to: null,
		});
	});

	it("defaults to all time when no preset is given", () => {
		expect(resolvePeriod(undefined, deviceClock(), NOW)).toEqual({
			from: null,
			to: null,
		});
	});

	it("includes today in the last 30 days", () => {
		const { from, to } = resolvePeriod(
			{ preset: PeriodPreset.Last30Days },
			deviceClock(),
			NOW,
		);
		expect(from).toEqual(new Date(2025, 3, 16, 0, 0, 0, 0));
		expect(to?.getDate()).toBe(15);
		expect(to?.getHours()).toBe(23);
	});

	it("covers 180 days with today in the last six months", () => {
		const { from, to } = resolvePeriod(
			{ preset: PeriodPreset.Last180Days },
			deviceClock(),
			NOW,
		);
		expect(from).toEqual(new Date(2024, 10, 17, 0, 0, 0, 0));
		expect(to?.getDate()).toBe(15);
	});

	it("starts year to date on 1 January", () => {
		const { from } = resolvePeriod(
			{ preset: PeriodPreset.YearToDate },
			deviceClock(),
			NOW,
		);
		expect(from).toEqual(new Date(2025, 0, 1, 0, 0, 0, 0));
	});

	it("bounds last month to that month only", () => {
		const { from, to } = resolvePeriod(
			{ preset: PeriodPreset.LastMonth },
			deviceClock(),
			NOW,
		);
		expect(from).toEqual(new Date(2025, 3, 1, 0, 0, 0, 0));
		expect(to?.getMonth()).toBe(3);
		expect(to?.getDate()).toBe(30);
	});

	it("bounds last year to that calendar year", () => {
		const { from, to } = resolvePeriod(
			{ preset: PeriodPreset.LastYear },
			deviceClock(),
			NOW,
		);
		expect(from).toEqual(new Date(2024, 0, 1, 0, 0, 0, 0));
		expect(to?.getFullYear()).toBe(2024);
		expect(to?.getMonth()).toBe(11);
	});

	it("reads a custom range and extends the end to the full day", () => {
		const { from, to } = resolvePeriod(
			{ preset: PeriodPreset.Custom, from: "2025-02-01", to: "2025-02-10" },
			deviceClock(),
			NOW,
		);
		expect(from).toEqual(new Date(2025, 1, 1, 0, 0, 0, 0));
		expect(to?.getDate()).toBe(10);
		expect(to?.getHours()).toBe(23);
	});

	it("keeps exact instants in a custom range, in any browser timezone", () => {
		const from = "2026-10-09T04:00:00.000Z";
		const to = "2026-10-10T03:59:59.999Z";

		const range = resolvePeriod(
			{ preset: PeriodPreset.Custom, from, to },
			deviceClock(),
			NOW,
		);

		expect(iso(range.from)).toBe(from);
		expect(iso(range.to)).toBe(to);
	});

	it("leaves a missing custom bound open", () => {
		const { from, to } = resolvePeriod(
			{ preset: PeriodPreset.Custom, from: "2025-02-01" },
			deviceClock(),
			NOW,
		);
		expect(iso(from)).not.toBeNull();
		expect(to).toBeNull();
	});
});

describe("describePeriod", () => {
	it("names a preset", () => {
		expect(
			describePeriod({ preset: PeriodPreset.YearToDate }, deviceClock()),
		).toBe("Year to date");
	});

	it("spells out a custom range", () => {
		expect(
			describePeriod(
				{ preset: PeriodPreset.Custom, from: "2025-02-01", to: "2025-02-10" },
				deviceClock(),
			),
		).toBe("Feb 1, 2025 – Feb 10, 2025");
	});
});

describe("reporting range input", () => {
	it("preserves browser-resolved Bangkok day boundaries and timezone", () => {
		const input = analysisScopeSchema.parse({
			portfolioId: 1,
			dateFrom: "2025-01-02T17:00:00.000Z",
			dateTo: "2025-01-03T16:59:59.999Z",
			timeZone: "Asia/Bangkok",
		});

		expect(toDateRange(input)).toEqual({
			from: new Date("2025-01-02T17:00:00.000Z"),
			to: new Date("2025-01-03T16:59:59.999Z"),
		});
		expect(input.timeZone).toBe("Asia/Bangkok");
	});
});

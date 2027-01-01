import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** What makes a day, a week or a month from an instant without the end of the trading day. */
const OWN_DAY = [
	/\b(toDayKey|toDateString|isSameDay)\b/,
	/\b(start|end)Of(Day|Week|Month|Year)\b/,
	/\b(isToday|format)\b.* from "date-fns"/,
	/date_trunc\('(day|week|month|year)'/i,
	/at time zone '/i,
];

/** Each file has a reason. Other code uses src/lib/trading-day.ts or src/db/trading-day-sql.ts. */
const ALLOWED: Record<string, string> = {
	"src/lib/date.ts": "defines toDayKey",
	"src/lib/trading-day.ts": "defines the trading day",
	"src/db/trading-day-sql.ts": "defines the trading day in SQL",
	"src/lib/trade-list.ts": "the date on the calendar next to a time",
	"src/lib/trade-time.ts": "the date on the calendar next to a time",
	"src/components/reviews/review-trades.tsx":
		"the date on the calendar next to a time",
	"src/components/journal/risk-figures.tsx":
		"the time of a price, in the form that uses the clock of the device",
	"src/server/propEntryActions.ts":
		"the date of a payment to a prop firm, which has no time",
	"src/components/calendar/day-panel.tsx": "the name of a day key",
	"src/components/calendar/month-day.tsx": "the name of a day key",
	"src/components/calendar/month-header.tsx": "the name of a month",
	"src/components/journal/import-history.tsx": "when a file was imported",
	"src/components/journal/statement-preview.tsx":
		"the days that a broker statement prints",
	"src/components/journal/trade-playbook-check.tsx":
		"when the trader saved the check",
	"src/components/profile/session-settings.tsx": "when a device signed in",
	"src/components/journal/trade-draft-notice.tsx":
		"when this device saved a draft",
};

describe("one trading day", () => {
	it("is the only source of a day key", () => {
		const users = readdirSync("src", { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
			.map((entry) => join(entry.parentPath, entry.name))
			.filter((path) => !path.startsWith("src/test/"))
			.filter((path) => {
				const source = readFileSync(path, "utf8");
				return OWN_DAY.some((pattern) => pattern.test(source));
			});
		expect(users.sort()).toEqual(Object.keys(ALLOWED).sort());
	});
});

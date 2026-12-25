import type { NeonQueryFunction } from "@neondatabase/serverless";
import { getTableColumns } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { trades } from "@/db/schema";
import { TradeStatus } from "@/lib/trade";
import { TradeSortField } from "@/lib/trade-sort";
import { getTrades } from "@/server/getTrades";

const transport = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/db", async () => {
	const { drizzle } = await import("drizzle-orm/neon-http");
	return {
		db: drizzle(transport as unknown as NeonQueryFunction<false, false>),
	};
});
vi.mock("@/lib/auth", () => ({ requireUserId: async () => "list-user" }));
vi.mock("@tanstack/react-start", () => import("./server-fn-mock"));

const EXIT_DATES = [
	"2026-03-03 10:00:00",
	"2026-03-03 09:00:00",
	"2026-03-02 10:00:00",
];
const PAGE_DAYS = ["2026-03-03", "2026-03-02"];

/** A row in the column order of the page query: the trade, the closed quantity, the strategy. */
const pageRow = (exitDate: string, index: number) => {
	const values: Record<string, unknown> = {
		id: index + 1,
		portfolioId: 1,
		status: TradeStatus.Closed,
		entryDate: exitDate,
		exitDate,
	};
	return [
		...Object.keys(getTableColumns(trades)).map((key) => values[key] ?? null),
		null,
		null,
	];
};

const isPageQuery = (text: string) => text.includes('"trades"."notes"');
const isDayQuery = (text: string) => text.includes('"day_net_pnl"');

function answer(text: string) {
	if (isPageQuery(text)) return EXIT_DATES.map(pageRow);
	if (text.includes("count(*) filter")) return [[3, 3, "30", 0, 0, 0, 0]];
	return [];
}

/** The queries of one call, in the order that the server sends them. */
const sent = () =>
	transport.query.mock.calls.map(([text, params]) => ({
		text: text as string,
		params: params as unknown[],
	}));

describe("the queries of the Trades list", () => {
	beforeEach(() => {
		transport.query.mockReset();
		transport.query.mockImplementation(async (text: string) => ({
			rows: answer(text),
		}));
	});

	it.each(Object.values(TradeSortField))(
		"sorts ids, then reads full rows and exits for that page only: %s",
		async (sort) => {
			await getTrades({ data: { portfolioId: 1, sort, page: 2 } });
			const pages = sent().filter(({ text }) => isPageQuery(text));

			expect(pages).toHaveLength(1);
			const [, idPage, rest] =
				/ from \(select "id" from "trades" (.+? limit \$\d+ offset \$\d+)\) "page" (.+)$/.exec(
					pages[0].text,
				) ?? [];
			expect(idPage).toContain("order by");
			expect(rest).toContain('"trades"."id" = "page"."id"');
			expect(rest).toContain("order by");
			expect(pages[0].text).not.toContain("group by");
			expect(pages[0].params).toEqual(expect.arrayContaining([50]));
		},
	);

	it("adds up only the days of the page", async () => {
		await getTrades({ data: { portfolioId: 1 } });
		const [days, ...others] = sent().filter(({ text }) => isDayQuery(text));

		expect(others).toEqual([]);
		expect(days.text).toMatch(/'YYYY-MM-DD'\) in \(\$\d+, \$\d+\)/);
		expect(days.params).toEqual(
			expect.arrayContaining([
				...PAGE_DAYS,
				"2026-02-28T00:00:00.000Z",
				"2026-03-05T00:00:00.000Z",
			]),
		);
	});

	it("reads no days for an order without day headings", async () => {
		await getTrades({
			data: { portfolioId: 1, sort: TradeSortField.NetPnl },
		});
		expect(sent().some(({ text }) => isDayQuery(text))).toBe(false);
	});
});

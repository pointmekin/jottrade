import { eq } from "drizzle-orm";
import { db } from "@/db";
import { chartPreferences } from "@/db/schema";
import { ChartView } from "@/lib/chart-view";

export async function loadChartView(userId: string): Promise<ChartView> {
	const [row] = await db
		.select({ view: chartPreferences.view })
		.from(chartPreferences)
		.where(eq(chartPreferences.userId, userId));
	return row?.view ?? ChartView.JotTrade;
}

export async function saveChartView(userId: string, view: ChartView) {
	await db
		.insert(chartPreferences)
		.values({ userId, view })
		.onConflictDoUpdate({ target: chartPreferences.userId, set: { view } });
	return view;
}

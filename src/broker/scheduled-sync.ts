import { createHash, timingSafeEqual } from "node:crypto";
import { staleConnectionIds } from "@/db/broker-connections";
import { removeExpiredTrades } from "@/db/trade-removal";
import { syncConnection } from "./sync";

/** Vercel stops a function after 300 seconds. The rest waits for the next run, oldest first. */
const TIME_BUDGET_MS = 200_000;
const PARALLEL = 5;

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Vercel Cron sends CRON_SECRET as a bearer token. Without the secret, no request is allowed. */
export function isCronRequest(request: Request) {
	const secret = process.env.CRON_SECRET;
	return (
		Boolean(secret) &&
		timingSafeEqual(
			digest(request.headers.get("authorization") ?? ""),
			digest(`Bearer ${secret}`),
		)
	);
}

/** Exness deletes history after 30 days and Binance after 3 months, so an account must also sync while nobody opens the app. */
export async function syncAllStale() {
	const deadline = Date.now() + TIME_BUDGET_MS;
	const waiting = await staleConnectionIds();
	const total = waiting.length;
	let failed = 0;
	while (waiting.length && Date.now() < deadline) {
		const results = await Promise.all(
			waiting.splice(0, PARALLEL).map(syncConnection),
		);
		failed += results.filter((result) => result.error).length;
	}
	return {
		synced: total - waiting.length - failed,
		failed,
		left: waiting.length,
	};
}

/** The work of the daily job. A step that fails does not stop the other one. */
export async function runDailyJob() {
	const [removal, sync] = await Promise.allSettled([
		removeExpiredTrades(),
		syncAllStale(),
	]);
	for (const result of [removal, sync])
		if (result.status === "rejected")
			console.error("A step of the daily job failed.", result.reason);
	return {
		isComplete: removal.status === "fulfilled" && sync.status === "fulfilled",
		report: {
			...(sync.status === "fulfilled" ? sync.value : { error: "sync" }),
			trades:
				removal.status === "fulfilled" ? removal.value : { error: "removal" },
		},
	};
}

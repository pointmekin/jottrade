const FIRST_SYNC_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

async function syncBrokers(serverUrl: string, secret: string) {
	try {
		const response = await fetch(`${serverUrl}/api/cron/broker-sync`, {
			headers: { authorization: `Bearer ${secret}` },
		});
		const text = await response.text();
		if (!response.ok) throw new Error(`status ${response.status}: ${text}`);
		console.log(`Daily broker sync: ${text}`);
	} catch (error) {
		console.error("The daily broker sync failed.", error);
	}
}

/**
 * Does the work of the cron job in vite.config.ts. The first sync is soon after
 * the start, because a computer at home can be off at a fixed hour.
 */
export function startDailyBrokerSync(serverUrl: string, secret: string) {
	// The timers must not keep the process when Docker stops the server.
	setTimeout(() => {
		void syncBrokers(serverUrl, secret);
		setInterval(() => void syncBrokers(serverUrl, secret), DAY_MS).unref();
	}, FIRST_SYNC_MS).unref();
}

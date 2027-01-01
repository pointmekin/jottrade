import { eq } from "drizzle-orm";
import { db } from "@/db";
import { tradingSessionSettings } from "@/db/schema";
import { DEFAULT_SESSIONS, type SessionWindow } from "@/lib/trading-session";

/** The sessions of the trader, and if the app must still say that the windows changed. */
export async function loadSessionSettings(userId: string) {
	const [row] = await db
		.select({
			sessions: tradingSessionSettings.sessions,
			isChangeUnseen: tradingSessionSettings.isChangeUnseen,
		})
		.from(tradingSessionSettings)
		.where(eq(tradingSessionSettings.userId, userId));
	return {
		sessions: row?.sessions ?? DEFAULT_SESSIONS,
		isChangeUnseen: row?.isChangeUnseen ?? false,
	};
}

export const loadSessions = async (userId: string) =>
	(await loadSessionSettings(userId)).sessions;

/** A trader who saves the list knows the new windows. */
export async function saveSessions(userId: string, sessions: SessionWindow[]) {
	const saved = { sessions, isChangeUnseen: false };
	await db
		.insert(tradingSessionSettings)
		.values({ userId, ...saved })
		.onConflictDoUpdate({ target: tradingSessionSettings.userId, set: saved });
	return saved;
}

export const markChangeSeen = (userId: string) =>
	db
		.update(tradingSessionSettings)
		.set({ isChangeUnseen: false })
		.where(eq(tradingSessionSettings.userId, userId));

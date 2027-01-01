import { useEffect, useState, useSyncExternalStore } from "react";
import { newId } from "@/lib/new-id";
import { DEVICE_STORAGE_ERROR } from "@/lib/review-autosave";
import {
	readTradeDraft,
	TRADE_DRAFT_SAVE_DELAY_MS,
	TRADE_DRAFTS_CLEARED_EVENT,
	TradeDraftStatus,
	type TradeDraftValues,
	tradeDraftKey,
	writeTradeDraft,
} from "@/lib/trade-draft";

const TRADE_DRAFT_EVENT = "jottrade:trade-draft";
const FLUSH_EVENT = "jottrade:trade-draft-flush";

/** A form that closes can still hold the last change. The next form must read it, not write over it. */
export const flushTradeDrafts = () =>
	window.dispatchEvent(new Event(FLUSH_EVENT));

type TradeDraftState = {
	draftId: string;
	savedAt: string | null;
	isUnreadable: boolean;
	storageError: string | null;
};

class TradeDraftController {
	readonly restored: TradeDraftValues | undefined;
	private state: TradeDraftState;
	private pending: TradeDraftValues | null = null;
	private timer: ReturnType<typeof setTimeout> | undefined;
	private listeners = new Set<() => void>();
	constructor(private key: string | undefined) {
		this.state = {
			draftId: newId(),
			savedAt: null,
			isUnreadable: false,
			storageError: null,
		};
		if (!key || typeof window === "undefined") return;
		try {
			// A browser that blocks storage throws when a script reads window.localStorage.
			const stored = readTradeDraft(window.localStorage, key);
			if (stored.status === TradeDraftStatus.Ready) {
				this.restored = stored.draft.values;
				this.state.draftId = stored.draft.draftId;
				this.state.savedAt = stored.draft.savedAt;
			}
			this.state.isUnreadable = stored.status === TradeDraftStatus.Unreadable;
		} catch {
			this.state.storageError = DEVICE_STORAGE_ERROR;
		}
	}
	subscribe = (listener: () => void) => {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	};
	getSnapshot = () => this.state;
	private publish(patch: Partial<TradeDraftState>) {
		this.state = { ...this.state, ...patch };
		for (const listener of this.listeners) listener();
		window.dispatchEvent(new Event(TRADE_DRAFT_EVENT));
	}
	schedule = (values: TradeDraftValues) => {
		if (this.state.isUnreadable) return;
		this.pending = values;
		clearTimeout(this.timer);
		this.timer = setTimeout(() => this.flush(), TRADE_DRAFT_SAVE_DELAY_MS);
	};
	flush() {
		clearTimeout(this.timer);
		const values = this.pending;
		if (!values || !this.key) return;
		const savedAt = new Date().toISOString();
		try {
			writeTradeDraft(window.localStorage, this.key, {
				v: 1,
				draftId: this.state.draftId,
				savedAt,
				values,
			});
			this.pending = null;
			this.publish({ savedAt, storageError: null });
		} catch {
			this.publish({ storageError: DEVICE_STORAGE_ERROR });
		}
	}
	forget() {
		clearTimeout(this.timer);
		this.pending = null;
	}
	discard() {
		this.forget();
		let storageError: string | null = null;
		try {
			if (this.key) window.localStorage.removeItem(this.key);
		} catch {
			storageError = DEVICE_STORAGE_ERROR;
		}
		this.publish({
			draftId: newId(),
			savedAt: null,
			isUnreadable: false,
			storageError,
		});
	}
	logged() {
		if (!this.state.isUnreadable) return this.discard();
		this.forget();
		this.publish({ draftId: newId() });
	}
}

function draftKey(userId: string | undefined, portfolioId: number | undefined) {
	return userId && portfolioId ? tradeDraftKey(userId, portfolioId) : undefined;
}

export function useTradeDraft(
	userId: string | undefined,
	portfolioId: number | undefined,
) {
	const [controller] = useState(
		() => new TradeDraftController(draftKey(userId, portfolioId)),
	);
	const state = useSyncExternalStore(
		controller.subscribe,
		controller.getSnapshot,
		controller.getSnapshot,
	);
	useEffect(() => {
		const flush = () => controller.flush();
		// A phone can end a hidden page with no later event.
		const flushHidden = () => {
			if (document.visibilityState === "hidden") flush();
		};
		const forget = () => controller.forget();
		// A reload or a closed tab does not unmount the form.
		window.addEventListener("pagehide", flush);
		window.addEventListener(FLUSH_EVENT, flush);
		document.addEventListener("visibilitychange", flushHidden);
		window.addEventListener(TRADE_DRAFTS_CLEARED_EVENT, forget);
		return () => {
			window.removeEventListener("pagehide", flush);
			window.removeEventListener(FLUSH_EVENT, flush);
			document.removeEventListener("visibilitychange", flushHidden);
			window.removeEventListener(TRADE_DRAFTS_CLEARED_EVENT, forget);
			flush();
		};
	}, [controller]);
	return {
		...state,
		restored: controller.restored,
		schedule: controller.schedule,
		flush: () => controller.flush(),
		discard: () => controller.discard(),
		logged: () => controller.logged(),
	};
}

function subscribeToDrafts(listener: () => void) {
	window.addEventListener(TRADE_DRAFT_EVENT, listener);
	window.addEventListener("storage", listener);
	return () => {
		window.removeEventListener(TRADE_DRAFT_EVENT, listener);
		window.removeEventListener("storage", listener);
	};
}

export function hasStoredTradeDraft(
	userId: string | undefined,
	portfolioId: number | undefined,
) {
	const key = draftKey(userId, portfolioId);
	try {
		return key ? localStorage.getItem(key) !== null : false;
	} catch {
		return false;
	}
}

export function useHasTradeDraft(
	userId: string | undefined,
	portfolioId: number | undefined,
) {
	return useSyncExternalStore(
		subscribeToDrafts,
		() => hasStoredTradeDraft(userId, portfolioId),
		() => false,
	);
}

import { useEffect, useState } from "react";
import {
	defaultTemplateOf,
	templatesOf,
	useTradeTemplates,
} from "@/hooks/use-trade-templates";
import type {
	TradeCaptureDraft,
	TradeCaptureValues,
} from "@/lib/trade-capture";
import { hasDraftContent } from "@/lib/trade-draft";
import type { AccountRecord } from "@/server/portfolioActions";
import type { StartDraft } from "./use-capture-form";
import { hasStoredTradeDraft, type useTradeDraft } from "./use-trade-draft";

/** An account and nothing else: the trader pressed "Log trade". */
const isPlain = (start: StartDraft) => Object.keys(start).length === 1;

/**
 * What the form of an account starts with: its draft, the values that it got, or its default template.
 * `isTouched` is true after the trader changed something. Only then is there work to keep.
 */
export function useTradeStart({
	initialDraft,
	account,
	draft,
	onStart,
}: {
	initialDraft: StartDraft;
	account: AccountRecord | undefined;
	draft: ReturnType<typeof useTradeDraft>;
	onStart: (start: StartDraft) => void;
}) {
	const { data } = useTradeTemplates();
	const templates = templatesOf(data, account);
	const byDefault = defaultTemplateOf(templates, initialDraft.portfolioId);
	const [begin] = useState<StartDraft>(() =>
		byDefault && isPlain(initialDraft)
			? { ...byDefault.values, ...initialDraft, templateId: byDefault.id }
			: initialDraft,
	);
	const [templateId, setTemplateId] = useState(
		draft.restored ? undefined : begin.templateId,
	);
	const [isTouched, setIsTouched] = useState(
		Boolean(draft.restored) || Boolean(initialDraft.isMoved),
	);
	const canTakeDefault =
		isPlain(begin) && !isTouched && !draft.savedAt && !draft.isUnreadable;
	const isDefaultLate = canTakeDefault && byDefault !== undefined;
	useEffect(() => {
		// The templates can arrive after the form is open.
		if (isDefaultLate) onStart({ portfolioId: initialDraft.portfolioId });
	}, [isDefaultLate, initialDraft.portfolioId, onStart]);
	return {
		begin,
		templates,
		templateId,
		isTouched,
		setIsTouched,
		/** After "Discard draft". */
		restart: () => {
			setTemplateId(initialDraft.isMoved ? undefined : begin.templateId);
			setIsTouched(false);
		},
	};
}

/** The values that still hold in another account. A balance belongs to one account, and a rate to one currency. */
function valuesForAccount(
	values: TradeCaptureValues,
	from: AccountRecord | undefined,
	to: AccountRecord,
): TradeCaptureDraft {
	const isSameCurrency = from?.currency === to.currency;
	const moved = {
		...values,
		balanceAccount: "",
		ruleNote: "",
		entryQuoteToAccountRate: isSameCurrency
			? values.entryQuoteToAccountRate
			: "",
		exitQuoteToAccountRate: isSameCurrency ? values.exitQuoteToAccountRate : "",
		portfolioId: to.id,
	};
	// A strategy or a tag of the sample would stay behind after its removal.
	if (Boolean(from?.isSample) !== Boolean(to.isSample))
		return { ...moved, setupId: null, tagIds: [] };
	return moved;
}

/** The other account opens with its own draft, or with these values. Without work to keep, it starts as "Log trade" does there. */
export function startInAccount({
	values,
	from,
	to,
	draft,
	userId,
	hasWork,
}: {
	values: TradeCaptureValues;
	from: AccountRecord | undefined;
	to: AccountRecord;
	draft: ReturnType<typeof useTradeDraft>;
	userId: string | undefined;
	hasWork: boolean;
}): StartDraft {
	if (!hasWork) return { portfolioId: to.id };
	const hasContent = hasDraftContent(values);
	if (hasStoredTradeDraft(userId, to.id)) {
		if (hasContent) draft.schedule(values);
		return { portfolioId: to.id };
	}
	// A chosen strategy or confidence is stored too, although it is not text.
	draft.flush();
	const isStored = !draft.isUnreadable && hasStoredTradeDraft(userId, from?.id);
	draft.logged();
	return {
		...valuesForAccount(values, from, to),
		isMoved: hasContent || isStored,
	};
}

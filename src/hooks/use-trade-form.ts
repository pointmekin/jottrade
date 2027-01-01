import { useEffect } from "react";
import { useWatch } from "react-hook-form";
import { isQuietWrite } from "@/lib/quiet-write";
import type { TradeCaptureValues } from "@/lib/trade-capture";
import { hasDraftContent } from "@/lib/trade-draft";
import type { AccountRecord } from "@/server/portfolioActions";
import {
	blankCapture,
	type StartDraft,
	useCaptureForm,
} from "./use-capture-form";
import { useLatest } from "./use-latest";
import { useTradeDraft } from "./use-trade-draft";
import { startInAccount, useTradeStart } from "./use-trade-start";

/** The "Log trade" form of one account, with the local draft of what the trader types. */
export function useTradeForm({
	initialDraft,
	account,
	userId,
	onStart,
}: {
	initialDraft: StartDraft;
	account: AccountRecord | undefined;
	userId: string | undefined;
	onStart: (start: StartDraft) => void;
}) {
	const draft = useTradeDraft(userId, initialDraft.portfolioId);
	const { schedule } = draft;
	const { isMoved = false } = initialDraft;
	const start = useTradeStart({ initialDraft, account, draft, onStart });
	const { begin, templates, templateId, isTouched, setIsTouched } = start;
	const { form, patch, startValues } = useCaptureForm(draft.restored ?? begin);
	const touched = useLatest(isTouched);
	useEffect(() => {
		// The draft of the form before is gone, so save the moved values at once.
		if (isMoved) schedule(form.getValues());
		const subscription = form.watch((changed, { name }) => {
			if (!name || (isQuietWrite(form) && !touched.current)) return;
			setIsTouched(true);
			schedule(changed);
		});
		return () => subscription.unsubscribe();
	}, [form, schedule, isMoved, touched, setIsTouched]);
	const observed = useWatch({ control: form.control });
	const values = { ...form.getValues(), ...observed };
	/** A template that nobody changed is no work to keep. */
	const canKeep = hasDraftContent(values) && (isTouched || !templateId);
	return {
		draft,
		form,
		patch,
		values,
		templates,
		templateId,
		canKeep,
		reset: () => {
			draft.discard();
			form.reset(isMoved ? blankCapture() : startValues(begin));
			start.restart();
		},
		changeAccount: (next: AccountRecord) =>
			onStart(
				startInAccount({
					values,
					from: account,
					to: next,
					draft,
					userId,
					hasWork: isTouched || canKeep,
				}),
			),
		startWith: (
			next: Partial<TradeCaptureValues>,
			nextTemplateId: number | null,
			isClosed: boolean,
		) => {
			draft.logged();
			onStart({
				...next,
				portfolioId: initialDraft.portfolioId,
				templateId: nextTemplateId,
				isMoved: isTouched || canKeep,
				isClosed,
			});
		},
	};
}

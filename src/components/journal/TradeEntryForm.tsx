import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { type FieldErrors, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { useAccountBalance } from "@/hooks/use-account-balance";
import { useAccounts } from "@/hooks/use-accounts";
import { useRuleCheck } from "@/hooks/use-rule-check";
import { hasStoredTradeDraft, useTradeDraft } from "@/hooks/use-trade-draft";
import { authClient } from "@/lib/auth-client";
import { formatMoney } from "@/lib/currency";
import { localDateTimeToIso, toDateTimeLocalValue } from "@/lib/date";
import { isOnToday, moreTitle, stopSideError } from "@/lib/log-trade";
import { invalidateTradeQueries } from "@/lib/query-keys";
import { brokenRulesOf } from "@/lib/risk-rule-evaluation";
import { TradeSide } from "@/lib/trade";
import {
	type TradeCaptureDraft,
	type TradeCaptureValues,
	tradeCaptureSchema,
} from "@/lib/trade-capture";
import { hasDraftContent } from "@/lib/trade-draft";
import type { AccountRecord } from "@/server/portfolioActions";
import { createTrade } from "@/server/tradeActions";
import { LogTradeCore, LogTradeExit, LogTradeMore } from "./log-trade-fields";
import {
	LogTradeFooter,
	LogTradeHeader,
	type LogTradePanelParts,
	StatusControl,
} from "./log-trade-frame";
import { TradeDraftChoice, TradeDraftNotice } from "./trade-draft-notice";
import type { CaptureForm } from "./trade-entry-fields";
import { TradeStrategyField } from "./trade-entry-fields";
import {
	FoldedFields,
	QuoteCurrencyField,
	RiskSummary,
} from "./trade-risk-fields";

type TradeEntryFormProps = LogTradePanelParts & {
	onSuccess?: () => void;
	onCancel?: () => void;
	initialDraft?: TradeCaptureDraft;
};

export function TradeEntryForm(props: TradeEntryFormProps) {
	const { activeAccount } = useAccounts();
	// The form keeps its account when the active account of the app changes.
	const [start, setStart] = useState<StartDraft | undefined>(
		props.initialDraft,
	);
	if (!start) {
		if (activeAccount) setStart({ portfolioId: activeAccount.id });
		return (
			<>
				<LogTradeHeader title={props.title} close={props.close} />
				<p className="px-5 text-sm">Loading your account…</p>
			</>
		);
	}
	return (
		<TradeEntryCapture
			{...props}
			key={start.portfolioId}
			initialDraft={start}
			onAccountChange={setStart}
		/>
	);
}

/** `isMoved` marks values that came from the form of another account. */
type StartDraft = TradeCaptureDraft & { isMoved?: boolean };

function blankCapture(): TradeCaptureValues {
	return {
		symbol: "",
		side: TradeSide.Long,
		entryPrice: "",
		quantity: "",
		entryDate: toDateTimeLocalValue(new Date()),
		targetPrice: "",
		initialStopPrice: "",
		entryQuoteToAccountRate: "",
		balanceAccount: "",
		confirmedUnitQuoteCurrency: "",
		exitPrice: "",
		exitDate: "",
		fees: "",
		notes: "",
		ruleNote: "",
		exitQuoteToAccountRate: "",
	};
}

const EXIT_FIELDS = [
	"exitPrice",
	"exitDate",
	"exitQuoteToAccountRate",
] as const satisfies (keyof TradeCaptureValues)[];
const MORE_FIELDS = [
	"entryQuoteToAccountRate",
	"balanceAccount",
	"fees",
	"confidence",
	"notes",
] as const satisfies (keyof TradeCaptureValues)[];

const hasExit = (values: Partial<TradeCaptureValues>) =>
	EXIT_FIELDS.some((name) => values[name]);
const hasMore = (values: Partial<TradeCaptureValues>) =>
	MORE_FIELDS.some((name) => values[name]);

/** Open or closed. Going back to Open clears the exit, and Closed brings it back. */
function useExitFields(form: CaptureForm) {
	const [isClosed, setIsClosed] = useState(() => hasExit(form.getValues()));
	const kept = useRef<Partial<TradeCaptureValues>>({});
	const change = (next: boolean) => {
		if (!next) {
			const { exitPrice, exitDate, exitQuoteToAccountRate } = form.getValues();
			kept.current = { exitPrice, exitDate, exitQuoteToAccountRate };
		}
		for (const name of EXIT_FIELDS)
			form.setValue(name, next ? (kept.current[name] ?? "") : "");
		form.clearErrors([...EXIT_FIELDS]);
		setIsClosed(next);
	};
	const sync = () => {
		kept.current = {};
		setIsClosed(hasExit(form.getValues()));
	};
	return { isClosed, change, sync };
}

/** The values that still hold in another account. A balance belongs to one account, and a rate to one currency. */
function valuesForAccount(
	values: TradeCaptureValues,
	from: AccountRecord | undefined,
	to: AccountRecord,
): StartDraft {
	const isSameCurrency = from?.currency === to.currency;
	return {
		...values,
		balanceAccount: "",
		ruleNote: "",
		entryQuoteToAccountRate: isSameCurrency
			? values.entryQuoteToAccountRate
			: "",
		exitQuoteToAccountRate: isSameCurrency ? values.exitQuoteToAccountRate : "",
		portfolioId: to.id,
		isMoved: true,
	};
}

function useSaveTrade({
	account,
	draft,
	notifyStored,
	onSuccess,
}: {
	account: AccountRecord | undefined;
	draft: ReturnType<typeof useTradeDraft>;
	notifyStored: ReturnType<typeof useRuleCheck>["notifyStored"];
	onSuccess?: () => void;
}) {
	const client = useQueryClient();
	const { activeAccount } = useAccounts();
	return useMutation({
		mutationFn: (capture: TradeCaptureValues) => {
			if (!account) throw new Error("The reviewed account is unavailable.");
			return createTrade({
				data: {
					...capture,
					portfolioId: account.id,
					entryDate: localDateTimeToIso(capture.entryDate),
					exitDate: capture.exitDate
						? localDateTimeToIso(capture.exitDate)
						: undefined,
					clientDraftId: draft.draftId,
				},
			});
		},
		onSuccess: async ({ ruleCheck }) => {
			notifyStored(ruleCheck);
			draft.logged();
			await invalidateTradeQueries(client);
			const isElsewhere = account && account.id !== activeAccount?.id;
			toast.success(
				isElsewhere
					? `Trade saved to ${account.name}`
					: "Trade saved to journal",
			);
			onSuccess?.();
		},
	});
}

function startValuesOf(initial: Partial<StartDraft>): TradeCaptureValues {
	const values: TradeCaptureValues & Partial<StartDraft> = {
		...blankCapture(),
		...initial,
	};
	delete values.isMoved;
	delete values.portfolioId;
	return values;
}

function patchForm(form: CaptureForm, changes: Partial<TradeCaptureValues>) {
	for (const [key, value] of Object.entries(changes))
		form.setValue(key as keyof TradeCaptureValues, value, {
			shouldValidate: true,
		});
}

function TradeEntryCapture({
	onSuccess,
	onCancel,
	initialDraft,
	onAccountChange,
	title,
	close,
}: TradeEntryFormProps & {
	initialDraft: StartDraft;
	onAccountChange: (start: StartDraft) => void;
}) {
	const { accounts } = useAccounts();
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	const account = accounts.find((item) => item.id === initialDraft.portfolioId);
	const currency = account?.currency ?? "USD";
	const draft = useTradeDraft(userId, initialDraft.portfolioId);
	const { schedule } = draft;
	const { isMoved = false } = initialDraft;
	const [isChoosing, setIsChoosing] = useState(
		Boolean(draft.restored) && Object.keys(initialDraft).length > 1,
	);
	const form = useForm<TradeCaptureValues>({
		resolver: zodResolver(tradeCaptureSchema),
		defaultValues: draft.restored
			? { ...blankCapture(), ...draft.restored }
			: startValuesOf(initialDraft),
	});
	const exit = useExitFields(form);
	const [isMoreOpen, setIsMoreOpen] = useState(() => hasMore(form.getValues()));
	const more = useRef<HTMLDetailsElement>(null);
	const stopErrorId = useId();
	useEffect(() => {
		// The draft of the old account is gone, so save the moved values at once.
		if (isMoved) schedule(form.getValues());
		const subscription = form.watch((changed, { name }) => {
			if (name) schedule(changed);
		});
		return () => subscription.unsubscribe();
	}, [form, schedule, isMoved]);
	const observed = useWatch({ control: form.control });
	const values = { ...form.getValues(), ...observed };
	const { check, notifyStored } = useRuleCheck(values, account?.id);
	const save = useSaveTrade({ account, draft, notifyStored, onSuccess });
	const discard = () => {
		draft.discard();
		form.reset(isMoved ? blankCapture() : startValuesOf(initialDraft));
		exit.sync();
		setIsMoreOpen(hasMore(form.getValues()));
	};
	const changeAccount = (next: AccountRecord) => {
		const isKept =
			!hasDraftContent(values) || hasStoredTradeDraft(userId, next.id);
		if (isKept) return onAccountChange({ portfolioId: next.id });
		draft.discard();
		onAccountChange(valuesForAccount(values, account, next));
	};
	const submit = (capture: TradeCaptureValues) => {
		if (stopSideError(capture)) return form.setFocus("initialStopPrice");
		if (exit.isClosed && !capture.exitPrice)
			return form.setError(
				"exitPrice",
				{ message: "Enter the exit price, or switch to Open." },
				{ shouldFocus: true },
			);
		draft.flush();
		save.mutate(capture);
	};
	// The form focuses the first invalid field after this, so the field must be visible by then.
	const reveal = (errors: FieldErrors<TradeCaptureValues>) => {
		if (more.current && MORE_FIELDS.some((name) => errors[name]))
			more.current.open = true;
	};
	if (isChoosing)
		return (
			<>
				<LogTradeHeader title={title} close={close} />
				<div className="px-5 pb-5">
					<TradeDraftChoice
						savedAt={draft.savedAt}
						onContinue={() => setIsChoosing(false)}
						onStartNew={() => {
							discard();
							setIsChoosing(false);
						}}
					/>
				</div>
			</>
		);
	const hasDraftProblem = draft.isUnreadable || Boolean(draft.storageError);
	const isNoticeFirst = Boolean(draft.restored) || hasDraftProblem;
	const notice = (
		<TradeDraftNotice
			savedAt={draft.savedAt}
			isUnreadable={draft.isUnreadable}
			storageError={draft.storageError}
			onDiscard={discard}
		/>
	);
	const patch = (changes: Partial<TradeCaptureValues>) =>
		patchForm(form, changes);
	return (
		<Form {...form}>
			<form
				className="flex min-h-0 flex-1 flex-col"
				onSubmit={form.handleSubmit(submit, reveal)}
			>
				<fieldset
					disabled={save.isPending}
					className="flex min-h-0 min-w-0 flex-1 flex-col"
				>
					<LogTradeHeader title={title} close={close}>
						<StatusControl isClosed={exit.isClosed} onChange={exit.change} />
					</LogTradeHeader>
					<div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pt-1 pb-4">
						{isNoticeFirst && notice}
						<div className="space-y-2.5">
							<LogTradeCore
								form={form}
								values={values}
								accounts={accounts}
								account={account}
								onAccountChange={changeAccount}
								stopErrorId={stopErrorId}
							/>
							{exit.isClosed && (
								<LogTradeExit form={form} values={values} currency={currency} />
							)}
							<QuoteCurrencyField values={values} onChange={patch} />
						</div>
						<RiskSummary
							values={values}
							currency={currency}
							portfolioId={account?.id}
							errorId={stopErrorId}
							onChange={patch}
						>
							<RiskShortcuts
								values={values}
								currency={currency}
								portfolioId={account?.id}
								onUseBalance={(balanceAccount) => patch({ balanceAccount })}
							/>
						</RiskSummary>
						<TradeStrategyField form={form} />
						<FoldedFields
							ref={more}
							title={moreTitle(values, currency, exit.isClosed)}
							isOpen={isMoreOpen}
							onToggle={setIsMoreOpen}
						>
							<LogTradeMore
								form={form}
								values={values}
								currency={currency}
								isClosed={exit.isClosed}
							/>
						</FoldedFields>
						{!isNoticeFirst && notice}
					</div>
					<LogTradeFooter
						brokenCount={check ? brokenRulesOf(check).length : 0}
						isSaving={save.isPending}
						isDisabled={!account}
						canKeepDraft={hasDraftContent(values) && !hasDraftProblem}
						error={save.error}
						onCancel={onCancel}
					/>
				</fieldset>
			</form>
		</Form>
	);
}

/** The recorded balance is only offered. It counts after the trader takes it, and only for a trade of today. */
function RiskShortcuts({
	values,
	currency,
	portfolioId,
	onUseBalance,
}: {
	values: TradeCaptureValues;
	currency: string;
	portfolioId: number | undefined;
	onUseBalance: (balance: string) => void;
}): ReactNode {
	const balance = useAccountBalance(portfolioId);
	const isOffered =
		!values.balanceAccount && isOnToday(values.entryDate) && (balance ?? 0) > 0;
	if (!isOffered || balance === undefined) return null;
	return (
		<Button
			type="button"
			variant="link"
			className="h-auto px-0 text-muted-foreground hover:text-foreground pointer-coarse:min-h-9 pointer-coarse:px-0"
			onClick={() => onUseBalance(String(balance))}
		>
			{`Use your balance of ${formatMoney(balance, currency)}`}
		</Button>
	);
}

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useAccounts } from "@/hooks/use-accounts";
import { useRuleCheck } from "@/hooks/use-rule-check";
import { useSavedSymbols } from "@/hooks/use-saved-symbols";
import { AccountEntryKind } from "@/lib/account-entry";
import { resolveCommandSymbol } from "@/lib/commands/aliases";
import {
	type AccountEntryParams,
	IntentType,
	type WriteIntent,
} from "@/lib/commands/types";
import {
	contractDefaults,
	type FilledContract,
	refillContract,
} from "@/lib/contract";
import { localDateTimeToIso, toDateTimeLocalValue } from "@/lib/date";
import { FIELD_CLASS } from "@/lib/field-class";
import { newId } from "@/lib/new-id";
import {
	invalidateAccountEntryQueries,
	invalidateTradeQueries,
} from "@/lib/query-keys";
import { TradeSide } from "@/lib/trade";
import { newTradeSchema, type TradeCaptureValues } from "@/lib/trade-capture";
import { RiskCaptureSource } from "@/lib/trade-risk-schema";
import { addCashFlow } from "@/server/cashFlowActions";
import type { AccountRecord } from "@/server/portfolioActions";
import { createTrade } from "@/server/tradeActions";
import {
	TextField,
	type TradeErrors,
	TradeFields,
} from "./command-trade-fields";

const SELECT_CLASS = `w-full ${FIELD_CLASS}`;
const DECIMAL_PATTERN = /^(?:\d+(?:\.\d+)?|\.\d+)$/;
const CENTS_PATTERN = /^\d+(?:\.\d{1,2})?$/;

const isPositive = (value: string) =>
	DECIMAL_PATTERN.test(value) && Number(value) > 0;

type TradeDraft = TradeCaptureValues;

const withKnownSymbol = (draft: TradeDraft): TradeDraft => ({
	...draft,
	symbol: resolveCommandSymbol(draft.symbol.trim()),
});

function tradeErrorsOf(draft: TradeDraft) {
	const errors: TradeErrors = {};
	const { error } = newTradeSchema.safeParse(withKnownSymbol(draft));
	for (const { path, message } of error?.issues ?? [])
		errors[path[0] as keyof TradeDraft] ??= message;
	return errors;
}

/** Shows the errors at their fields after the first try, and follows each correction. */
function useTradeErrors(draft: TradeDraft, id: string) {
	const [isChecked, setIsChecked] = useState(false);
	const check = () => {
		setIsChecked(true);
		const errors = Object.entries(tradeErrorsOf(draft)).map(
			([name, message]) => ({
				message,
				input: document.getElementById(`${id}-${name}`),
			}),
		);
		const input = errors.find((item) => item.input)?.input;
		const fold = input?.closest("details");
		if (fold) fold.open = true;
		input?.focus();
		return {
			isValid: !errors.length,
			/** The risk fields have no place for a message of their own here. */
			otherError: errors.find((item) => !item.input)?.message,
		};
	};
	return { errors: isChecked ? tradeErrorsOf(draft) : {}, check };
}

/**
 * One preview is one trade, so its identity stays the same for each retry, also after an edit.
 * A lost response can hide a saved trade. Each account has its own identity, because the
 * server returns the stored trade of an identity and ignores the account of the retry.
 */
function useSaveTradeCommand() {
	const attempts = useRef(
		new Map<number, { draftId: string; sent: Set<string> }>(),
	);
	return async (accountId: number, draft: TradeDraft) => {
		const capture = newTradeSchema.parse(draft);
		const attempt = attempts.current.get(accountId) ?? {
			draftId: newId(),
			sent: new Set(),
		};
		attempts.current.set(accountId, attempt);
		attempt.sent.add(JSON.stringify(capture));
		const result = await createTrade({
			data: {
				...capture,
				portfolioId: accountId,
				entryDate: localDateTimeToIso(capture.entryDate),
				exitDate: capture.exitDate
					? localDateTimeToIso(capture.exitDate)
					: undefined,
				captureSource: RiskCaptureSource.Command,
				clientDraftId: attempt.draftId,
			},
		});
		return {
			ruleCheck: result.ruleCheck,
			mayMissEdit: result.duplicate && attempt.sent.size > 1,
		};
	};
}

async function saveAccountEntry(
	accountId: number,
	params: AccountEntryParams,
	amount: string,
) {
	if (!isPositive(amount) || !CENTS_PATTERN.test(amount)) {
		throw new Error("Enter a positive amount with at most two decimal places.");
	}
	const sign = params.kind === AccountEntryKind.Withdrawal ? -1 : 1;
	await addCashFlow({
		data: {
			portfolioId: accountId,
			kind: params.kind,
			amount: sign * Number(amount),
			occurredAt: new Date().toISOString(),
		},
	});
}

function titleOf(intent: WriteIntent) {
	if (intent.type === IntentType.Trade) return "Log trade";
	return intent.params.kind === AccountEntryKind.Deposit
		? "Add deposit"
		: "Add withdrawal";
}

function AccountSelect({
	id,
	accounts,
	value,
	onChange,
}: {
	id: string;
	accounts: AccountRecord[];
	value: number | undefined;
	onChange: (id: number) => void;
}) {
	return (
		<div className="space-y-1.5">
			<Label htmlFor={id}>Account</Label>
			<select
				id={id}
				className={SELECT_CLASS}
				value={value ?? ""}
				onChange={(event) => onChange(Number(event.target.value))}
				required
			>
				<option value="" disabled>
					Choose an account
				</option>
				{accounts.map((item) => (
					<option key={item.id} value={item.id}>
						{item.name} · {item.currency}
					</option>
				))}
			</select>
		</div>
	);
}

function initialDraft(intent: WriteIntent): TradeDraft {
	const params = intent.type === IntentType.Trade ? intent.params : {};
	return {
		symbol: params.symbol ?? "",
		side: params.side ?? TradeSide.Long,
		entryPrice: params.entryPrice ?? "",
		quantity: params.quantity ?? "",
		targetPrice: params.targetPrice ?? "",
		initialStopPrice: params.initialStopPrice ?? "",
		entryDate: toDateTimeLocalValue(new Date()),
		entryQuoteToAccountRate: "",
		balanceAccount: "",
		...contractDefaults(resolveCommandSymbol(params.symbol ?? "")),
		exitPrice: "",
		exitDate: "",
		exitQuoteToAccountRate: "",
		fees: "",
	};
}

/** The values of the trade, with the contract of its symbol filled in. */
function useTradeDraftState(intent: WriteIntent) {
	const [draft, setDraft] = useState(() => initialDraft(intent));
	const { data: saved = [] } = useSavedSymbols();
	const { symbol } = withKnownSymbol(draft);
	const [filled, setFilled] = useState<FilledContract>(() => ({
		symbol,
		facts: contractDefaults(symbol),
	}));
	const next = refillContract(filled, symbol, draft, saved);
	if (next) {
		setFilled(next.filled);
		setDraft({ ...draft, ...next.patch });
	}
	const patchDraft = (patch: Partial<TradeDraft>) =>
		setDraft((current) => ({ ...current, ...patch }));
	return [draft, patchDraft] as const;
}

function requestedCurrencyOf(intent: WriteIntent) {
	if (intent.type === IntentType.AccountEntry) return intent.params.currency;
	return undefined;
}

function initialAmount(intent: WriteIntent) {
	if (intent.type === IntentType.AccountEntry)
		return intent.params.amount ?? "";
	return "";
}

function useSaveIntent(
	intent: WriteIntent,
	handlers: {
		save: () => Promise<{ mayMissEdit: boolean }>;
		onSaved: () => void;
		onFailed: (cause: Error) => void;
		onSettled: () => void;
	},
) {
	const queryClient = useQueryClient();
	const isTrade = intent.type === IntentType.Trade;
	const invalidate = isTrade
		? invalidateTradeQueries
		: invalidateAccountEntryQueries;
	return useMutation({
		mutationFn: handlers.save,
		onSuccess: ({ mayMissEdit }) => {
			void invalidate(queryClient);
			if (mayMissEdit)
				toast.warning("An earlier try had already saved this trade.", {
					description:
						"Your last changes may not be in it. Check it in Trades.",
				});
			else toast.success(isTrade ? "Trade logged" : "Account entry added");
			handlers.onSaved();
		},
		onError: handlers.onFailed,
		onSettled: handlers.onSettled,
	});
}

interface CommandPreviewProps {
	intent: WriteIntent;
	warning?: string;
	onBack: () => void;
	onSuccess: () => void;
	onSavingChange?: (saving: boolean) => void;
}

export function CommandPreview({
	intent,
	warning,
	onBack,
	onSuccess,
	onSavingChange,
}: CommandPreviewProps) {
	const id = useId();
	const { accountsInUse, targetAccount } = useAccounts();
	// Freeze the reviewed account even if another part of the app changes the active account.
	const [accountId, setAccountId] = useState(targetAccount?.id);
	const account = accountsInUse.find((item) => item.id === accountId);
	const [draft, patchDraft] = useTradeDraftState(intent);
	const [amount, setAmount] = useState(() => initialAmount(intent));
	const isTrade = intent.type === IntentType.Trade;
	const { notifyStored } = useRuleCheck(
		draft,
		isTrade ? account?.id : undefined,
	);
	const [error, setError] = useState<string>();
	const saving = useRef(false);
	const saveTrade = useSaveTradeCommand();
	const { errors, check } = useTradeErrors(draft, id);
	const requestedCurrency = requestedCurrencyOf(intent);
	const hasCurrencyMismatch = Boolean(
		requestedCurrency && account && requestedCurrency !== account.currency,
	);
	const mutation = useSaveIntent(intent, {
		save: async () => {
			if (!account) throw new Error("Choose an account before saving.");
			if (isTrade) {
				const { ruleCheck, mayMissEdit } = await saveTrade(
					account.id,
					withKnownSymbol(draft),
				);
				notifyStored(ruleCheck);
				return { mayMissEdit };
			}
			await saveAccountEntry(account.id, intent.params, amount);
			return { mayMissEdit: false };
		},
		onSaved: onSuccess,
		onFailed: (cause) => setError(`Could not save. ${cause.message}`),
		onSettled: () => {
			saving.current = false;
			onSavingChange?.(false);
		},
	});

	return (
		<form
			className="space-y-4 p-5"
			onSubmit={(event) => {
				event.preventDefault();
				if (saving.current) return;
				if (isTrade) {
					const { isValid, otherError } = check();
					setError(otherError && `Could not save. ${otherError}`);
					if (!isValid) return;
				}
				saving.current = true;
				onSavingChange?.(true);
				setError(undefined);
				mutation.mutate();
			}}
		>
			<h2 className="pr-8 text-base font-medium">{titleOf(intent)}</h2>
			{warning && (
				<output className="block rounded-md bg-warning/10 px-3 py-2 text-sm text-foreground">
					{warning}
				</output>
			)}
			<fieldset disabled={mutation.isPending} className="space-y-4">
				<AccountSelect
					id={`${id}-account`}
					accounts={accountsInUse}
					value={account?.id}
					onChange={setAccountId}
				/>
				{intent.type === IntentType.Trade && (
					<TradeFields
						id={id}
						currency={account?.currency ?? "USD"}
						portfolioId={account?.id}
						draft={draft}
						errors={errors}
						onChange={patchDraft}
					/>
				)}
				{intent.type === IntentType.AccountEntry && (
					<div className="space-y-1.5">
						<TextField
							id={`${id}-amount`}
							label={`Amount (${account?.currency ?? "account currency"})`}
							value={amount}
							onChange={setAmount}
						/>
						<p className="text-xs text-muted-foreground">
							Recorded now in the selected account currency.
						</p>
					</div>
				)}
				{hasCurrencyMismatch && (
					<p role="alert" className="text-sm text-warning">
						{`You wrote ${requestedCurrency}. Choose an account in that currency.`}
					</p>
				)}
				{error && (
					<p role="alert" className="text-sm text-warning">
						{error}
					</p>
				)}
				<div className="flex justify-between gap-3 border-t border-border pt-4">
					<Button type="button" variant="ghost" onClick={onBack}>
						Back
					</Button>
					<Button
						type="submit"
						disabled={!account || hasCurrencyMismatch || mutation.isPending}
					>
						{mutation.isPending ? "Saving…" : "Confirm and save"}
					</Button>
				</div>
			</fieldset>
		</form>
	);
}

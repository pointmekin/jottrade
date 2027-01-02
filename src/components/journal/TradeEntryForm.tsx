import { type ReactNode, useCallback, useId, useRef, useState } from "react";
import type { FieldErrors } from "react-hook-form";
import { AccountChoices } from "@/components/account/account-choices";
import { FoldedFields } from "@/components/folded-fields";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form";
import { useAccountBalance } from "@/hooks/use-account-balance";
import { useAccounts } from "@/hooks/use-accounts";
import type { StartDraft } from "@/hooks/use-capture-form";
import { useMoney } from "@/hooks/use-money";
import { useRulePreview } from "@/hooks/use-rule-preview";
import { useSaveTrade } from "@/hooks/use-save-trade";
import { hasStoredTradeDraft } from "@/hooks/use-trade-draft";
import { useTradeForm } from "@/hooks/use-trade-form";
import { isInUse } from "@/lib/account";
import { authClient } from "@/lib/auth-client";
import { isOnToday, moreTitle, stopSideError } from "@/lib/log-trade";
import { brokenRulesOf } from "@/lib/risk-rule-evaluation";
import { TradeStatus } from "@/lib/trade";
import type {
	TradeCaptureDraft,
	TradeCaptureValues,
} from "@/lib/trade-capture";
import { newCloseIssues } from "@/lib/trade-close";
import { ContractFields } from "./contract-fields";
import { LogTradeCore, LogTradeExit, LogTradeMore } from "./log-trade-fields";
import {
	LogTradeFooter,
	LogTradeHeader,
	type LogTradePanelParts,
	StatusControl,
} from "./log-trade-frame";
import { SaveTemplateButton } from "./save-template-dialog";
import { TemplateMenu } from "./template-menu";
import {
	DraftStorageAlert,
	TradeDraftChoice,
	TradeDraftNotice,
} from "./trade-draft-notice";
import type { CaptureForm } from "./trade-entry-fields";
import { TradeStrategyField } from "./trade-entry-fields";
import { RiskSummary } from "./trade-risk-fields";

type TradeEntryFormProps = LogTradePanelParts & {
	onSuccess?: () => void;
	onCancel?: () => void;
	initialDraft?: TradeCaptureDraft;
};

export function TradeEntryForm(props: TradeEntryFormProps) {
	const { data: session } = authClient.useSession();
	const { activeAccount, targetAccount, group } = useAccounts();
	// The form keeps its account when the active account of the app changes.
	const [{ start, startCount }, setState] = useState<{
		start?: StartDraft;
		startCount: number;
	}>({ start: props.initialDraft, startCount: 0 });
	// Each start makes a new form, so no value of the form before stays in it.
	const setStart = useCallback(
		(next: StartDraft) =>
			setState((state) => ({
				start: next,
				startCount: state.startCount + 1,
			})),
		[],
	);
	if (!start) {
		if (targetAccount) setStart({ portfolioId: targetAccount.id });
		return (
			<>
				<LogTradeHeader title={props.title} close={props.close} />
				{group || activeAccount ? (
					<div className="min-h-0 overflow-y-auto px-5 pb-5">
						<p className="mb-2 text-sm">Which account is this trade in?</p>
						<AccountChoices
							label="Accounts"
							onChoose={({ id }) => setStart({ portfolioId: id })}
							noteOf={({ id }) =>
								hasStoredTradeDraft(session?.user.id, id) ? "Draft" : undefined
							}
						/>
					</div>
				) : (
					<p className="px-5 text-sm">Loading your account…</p>
				)}
			</>
		);
	}
	return (
		<TradeEntryCapture
			{...props}
			key={startCount}
			initialDraft={start}
			onStart={setStart}
		/>
	);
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
	"tagIds",
	"confidence",
	"notes",
] as const satisfies (keyof TradeCaptureValues)[];

const hasExit = (values: Partial<TradeCaptureValues>) =>
	EXIT_FIELDS.some((name) => values[name]);
const hasMore = (values: Partial<TradeCaptureValues>) =>
	MORE_FIELDS.some((name) => {
		const value = values[name];
		return Array.isArray(value) ? value.length > 0 : Boolean(value);
	});

/** Open or closed. Going back to Open clears the exit, and Closed brings it back. */
function useExitFields(form: CaptureForm, wasClosed = false) {
	const [isClosed, setIsClosed] = useState(
		() => wasClosed || hasExit(form.getValues()),
	);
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

function TradeEntryCapture({
	onSuccess,
	onCancel,
	initialDraft,
	onStart,
	title,
	close,
}: TradeEntryFormProps & {
	initialDraft: StartDraft;
	onStart: (start: StartDraft) => void;
}) {
	const { accounts } = useAccounts();
	const { data: session } = authClient.useSession();
	const userId = session?.user.id;
	const account = accounts.find((item) => item.id === initialDraft.portfolioId);
	// The account can be archived while the form is open. Its name stays, and the save says why it cannot go there.
	const choices = accounts.filter(
		(item) => isInUse(item) || item.id === account?.id,
	);
	const currency = account?.currency ?? "USD";
	const { draft, form, patch, values, templates, templateId, canKeep, ...act } =
		useTradeForm({ initialDraft, account, userId, onStart });
	const [isChoosing, setIsChoosing] = useState(
		Boolean(draft.restored) && Object.keys(initialDraft).length > 1,
	);
	const exit = useExitFields(form, initialDraft.isClosed);
	const [isMoreOpen, setIsMoreOpen] = useState(() => hasMore(form.getValues()));
	const more = useRef<HTMLDetailsElement>(null);
	const stopErrorId = useId();
	const { lines, notifyStored } = useRulePreview(values, account?.id);
	const save = useSaveTrade({ account, draft, notifyStored, onSuccess });
	// The panel still shows for a moment after a save, and a second press must not log the trade again.
	const isLocked = save.isPending || save.isSuccess;
	const discard = () => {
		act.reset();
		exit.sync();
		setIsMoreOpen(hasMore(form.getValues()));
	};
	// Prefilled values that the trader did not edit have no draft yet.
	const keep = () => {
		if (canKeep) draft.schedule(values);
		onCancel?.();
	};
	const submit = (capture: TradeCaptureValues) => {
		if (stopSideError(capture)) return form.setFocus("initialStopPrice");
		// The schema does not know that the trader chose Closed and left the exit empty.
		const issues = exit.isClosed
			? newCloseIssues({ ...capture, status: TradeStatus.Closed })
			: [];
		for (const [index, { field, message }] of issues.entries())
			form.setError(field, { message }, { shouldFocus: index === 0 });
		if (issues.length) return;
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
							draft.discard();
							onStart(initialDraft);
						}}
					/>
				</div>
			</>
		);
	const hasDraftProblem = draft.isUnreadable || Boolean(draft.storageError);
	const isNoticeFirst = Boolean(draft.restored) || draft.isUnreadable;
	const notice = (
		<TradeDraftNotice
			savedAt={draft.savedAt}
			isUnreadable={draft.isUnreadable}
			onDiscard={discard}
		/>
	);
	return (
		<Form {...form}>
			<form
				className="flex min-h-0 flex-1 flex-col"
				onSubmit={form.handleSubmit(submit, reveal)}
			>
				<fieldset
					disabled={isLocked}
					className="flex min-h-0 min-w-0 flex-1 flex-col"
				>
					<LogTradeHeader title={title} close={close}>
						<StatusControl isClosed={exit.isClosed} onChange={exit.change} />
					</LogTradeHeader>
					<div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pt-1 pb-4">
						{isNoticeFirst && notice}
						<TemplateMenu
							values={values}
							templates={templates}
							templateId={templateId}
							onStart={(next, id) => act.startWith(next, id, exit.isClosed)}
						/>
						<div className="space-y-2.5">
							<LogTradeCore
								form={form}
								values={values}
								accounts={choices}
								account={account}
								onAccountChange={act.changeAccount}
								stopErrorId={stopErrorId}
							/>
							{exit.isClosed && (
								<LogTradeExit form={form} values={values} currency={currency} />
							)}
							<ContractFields values={values} onChange={patch} />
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
							<SaveTemplateButton values={values} account={account} />
						</FoldedFields>
						{!isNoticeFirst && notice}
					</div>
					<LogTradeFooter
						broken={brokenRulesOf(lines)}
						isSaving={save.isPending}
						isDisabled={!account}
						canKeepDraft={canKeep && !hasDraftProblem}
						error={save.error}
						storageAlert={
							<DraftStorageAlert message={draft.storageError} values={values} />
						}
						onCancel={onCancel && keep}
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
	const { formatMoney } = useMoney();
	const balance = useAccountBalance(portfolioId);
	const isOffered =
		!values.balanceAccount && isOnToday(values.entryDate) && (balance ?? 0) > 0;
	if (!isOffered || balance === undefined) return null;
	return (
		<Button
			type="button"
			variant="link"
			className="h-auto px-0 text-muted-foreground hover:text-foreground pointer-coarse:min-h-11 pointer-coarse:px-0"
			onClick={() => onUseBalance(String(balance))}
		>
			{`Use your balance of ${formatMoney(balance, currency)}`}
		</Button>
	);
}

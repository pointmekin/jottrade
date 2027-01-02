import { type FormEvent, useId, useState } from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccounts } from "@/hooks/use-accounts";
import {
	defaultTemplateOf,
	templatesOf,
	useTemplateChange,
	useTradeTemplates,
} from "@/hooks/use-trade-templates";
import { FIELD_CLASS } from "@/lib/field-class";
import {
	describeTemplate,
	TRADE_TEMPLATE_NAME_MAX_LENGTH,
	type TradeTemplate,
} from "@/lib/trade-template";
import type { AccountRecord } from "@/server/portfolioActions";
import {
	deleteTradeTemplate,
	renameTradeTemplate,
	setAccountTemplate,
} from "@/server/tradeTemplateActions";
import { SettingsSection } from "./settings-section";

function ErrorText({ error }: { error: Error | null }) {
	if (!error) return null;
	return (
		<p role="alert" className="basis-full text-sm text-warning">
			{error.message}
		</p>
	);
}

function RenameForm({
	template,
	onClose,
}: {
	template: TradeTemplate;
	onClose: () => void;
}) {
	const id = useId();
	const [name, setName] = useState(template.name);
	const rename = useTemplateChange(() =>
		renameTradeTemplate({ data: { id: template.id, name } }),
	);
	const submit = (event: FormEvent) => {
		event.preventDefault();
		rename.mutate(undefined, { onSuccess: onClose });
	};
	return (
		<form
			onSubmit={submit}
			aria-label={`Rename ${template.name}`}
			className="max-w-md space-y-3 pt-2 pb-3"
		>
			<div className="space-y-2">
				<Label htmlFor={id}>Name</Label>
				<Input
					id={id}
					value={name}
					required
					autoFocus
					autoComplete="off"
					maxLength={TRADE_TEMPLATE_NAME_MAX_LENGTH}
					onChange={(event) => setName(event.target.value)}
				/>
			</div>
			<ErrorText error={rename.error} />
			<div className="flex gap-2">
				<Button type="submit" disabled={rename.isPending}>
					{rename.isPending ? "Saving…" : "Save name"}
				</Button>
				<Button type="button" variant="ghost" onClick={onClose}>
					Cancel
				</Button>
			</div>
		</form>
	);
}

function DeleteTemplate({ template }: { template: TradeTemplate }) {
	const remove = useTemplateChange(() =>
		deleteTradeTemplate({ data: { id: template.id } }),
	);
	return (
		<>
			<AlertDialog>
				<AlertDialogTrigger asChild>
					<Button
						variant="destructive-outline"
						disabled={remove.isPending}
						aria-label={`Delete ${template.name}`}
					>
						Delete
					</Button>
				</AlertDialogTrigger>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>{`Delete “${template.name}”?`}</AlertDialogTitle>
						<AlertDialogDescription>
							An account that starts new trades with it starts them empty again.
							The trades in your journal stay the same.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => remove.mutate(undefined)}
						>
							Delete template
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
			<ErrorText error={remove.error} />
		</>
	);
}

function TemplateRow({ template }: { template: TradeTemplate }) {
	const [isRenaming, setIsRenaming] = useState(false);
	return (
		<li className="py-2">
			<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
				<div className="min-w-0 flex-1 text-sm">
					<p className="break-words">{template.name}</p>
					<p className="break-words text-muted-foreground">
						{describeTemplate(template.values)}
						{template.sampleAccountId !== null &&
							". Only in the sample account"}
					</p>
				</div>
				<Button
					variant="outline"
					aria-expanded={isRenaming}
					aria-label={`Rename ${template.name}`}
					onClick={() => setIsRenaming(!isRenaming)}
				>
					Rename
				</Button>
				<DeleteTemplate template={template} />
			</div>
			{isRenaming && (
				<RenameForm template={template} onClose={() => setIsRenaming(false)} />
			)}
		</li>
	);
}

function AccountDefault({
	account,
	templates,
}: {
	account: AccountRecord;
	templates: TradeTemplate[];
}) {
	const id = useId();
	const change = useTemplateChange((templateId: number | null) =>
		setAccountTemplate({ data: { portfolioId: account.id, templateId } }),
	);
	const saved = defaultTemplateOf(templates, account.id)?.id ?? null;
	const shown = change.isPending ? change.variables : saved;
	return (
		<div className="space-y-2">
			<Label htmlFor={id}>{account.name}</Label>
			<select
				id={id}
				value={shown ?? ""}
				disabled={change.isPending}
				onChange={(event) =>
					change.mutate(event.target.value ? Number(event.target.value) : null)
				}
				className={`w-full ${FIELD_CLASS}`}
			>
				<option value="">Empty</option>
				{templates.map((template) => (
					<option key={template.id} value={template.id}>
						{template.name}
					</option>
				))}
			</select>
			<ErrorText error={change.error} />
		</div>
	);
}

export function TradeTemplatesSettings() {
	const { data: templates, isError, isPending, refetch } = useTradeTemplates();
	const { accountsInUse } = useAccounts();
	const choices = accountsInUse
		.map((account) => ({
			account,
			templates: templatesOf(templates, account),
		}))
		.filter((choice) => choice.templates.length > 0);
	return (
		<div className="space-y-8">
			<SettingsSection title="Templates" isPanel>
				<p className="max-w-prose text-sm text-muted-foreground">
					A template fills in a part of Log trade. The trades in your journal
					stay the same when you change or delete one.
				</p>
				{isPending && (
					<div className="space-y-2">
						<output className="sr-only">Loading templates</output>
						<Skeleton className="h-9 w-full" />
						<Skeleton className="h-9 w-full" />
					</div>
				)}
				{isError && (
					<div role="alert" className="flex items-center gap-3 text-sm">
						<span className="text-warning">Your templates did not load.</span>
						<Button variant="outline" size="sm" onClick={() => refetch()}>
							Try again
						</Button>
					</div>
				)}
				{templates?.length === 0 && (
					<p className="max-w-prose text-sm text-muted-foreground">
						No templates yet. Fill in a part of Log trade, open the last line of
						the form, and press “Save as template”.
					</p>
				)}
				{templates && templates.length > 0 && (
					<ul className="divide-y divide-border">
						{templates.map((template) => (
							<TemplateRow key={template.id} template={template} />
						))}
					</ul>
				)}
			</SettingsSection>
			{choices.length > 0 && (
				<SettingsSection title="New trades start with" isPanel>
					<p className="max-w-prose text-sm text-muted-foreground">
						Log trade opens with this template when the account has no draft.
					</p>
					<div className="max-w-xs space-y-3">
						{choices.map((choice) => (
							<AccountDefault key={choice.account.id} {...choice} />
						))}
					</div>
				</SettingsSection>
			)}
		</div>
	);
}

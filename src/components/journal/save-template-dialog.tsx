import { type FormEvent, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useTemplateChange } from "@/hooks/use-trade-templates";
import {
	filledParts,
	pickParts,
	TRADE_TEMPLATE_NAME_MAX_LENGTH,
	type TradeTemplateValues,
	tradeTemplateValuesSchema,
} from "@/lib/trade-template";
import type { AccountRecord } from "@/server/portfolioActions";
import { createTradeTemplate } from "@/server/tradeTemplateActions";

/** Offered when the form holds more than its side, which is never empty. */
export function SaveTemplateButton({
	values,
	account,
}: {
	values: TradeTemplateValues;
	account: AccountRecord | undefined;
}) {
	const [isOpen, setIsOpen] = useState(false);
	const [savedName, setSavedName] = useState("");
	if (!account || filledParts(values).length < 2) {
		// The form is empty again, so the text about the last template no longer fits.
		if (savedName) setSavedName("");
		return null;
	}
	return (
		<Dialog open={isOpen} onOpenChange={setIsOpen}>
			<DialogTrigger asChild>
				<Button type="button" variant="outline">
					Save as template
				</Button>
			</DialogTrigger>
			<DialogContent className="bg-card sm:max-w-sm">
				<SaveTemplateForm
					values={values}
					account={account}
					onSaved={setSavedName}
					onClose={() => setIsOpen(false)}
				/>
			</DialogContent>
			{/* Not a toast, because that covers "Log trade". */}
			<output className="ml-3 text-sm break-words text-muted-foreground">
				{savedName && `“${savedName}” is saved.`}
			</output>
		</Dialog>
	);
}

function SaveTemplateForm({
	values,
	account,
	onSaved,
	onClose,
}: {
	values: TradeTemplateValues;
	account: AccountRecord;
	onSaved: (name: string) => void;
	onClose: () => void;
}) {
	const nameId = useId();
	const [name, setName] = useState("");
	const [isDefault, setIsDefault] = useState(false);
	// A second Enter can come before the form shows that the first one is saving.
	const isSaving = useRef(false);
	const parts = filledParts(values);
	const [chosen, setChosen] = useState(
		() =>
			new Set(parts.filter(({ isPrice }) => !isPrice).map((part) => part.name)),
	);
	const save = useTemplateChange(() =>
		createTradeTemplate({
			data: {
				name,
				values: tradeTemplateValuesSchema.parse(pickParts(values, chosen)),
				portfolioId: account.id,
				isDefault,
			},
		}),
	);
	const toggle = (part: (typeof parts)[number]["name"]) => {
		const next = new Set(chosen);
		if (!next.delete(part)) next.add(part);
		setChosen(next);
	};
	const submit = (event: FormEvent) => {
		event.preventDefault();
		// React sends this event on to "Log trade", which would save the trade.
		event.stopPropagation();
		if (isSaving.current) return;
		isSaving.current = true;
		save.mutate(undefined, {
			onError: () => {
				isSaving.current = false;
			},
			onSuccess: () => {
				onSaved(name.trim());
				onClose();
			},
		});
	};
	return (
		<form onSubmit={submit} className="space-y-4">
			<DialogHeader>
				<DialogTitle>Save as template</DialogTitle>
				<DialogDescription>
					A new trade can start from it. Times and results are never in a
					template.
				</DialogDescription>
			</DialogHeader>
			<div className="space-y-2">
				<Label htmlFor={nameId}>Name</Label>
				<Input
					id={nameId}
					value={name}
					required
					autoComplete="off"
					maxLength={TRADE_TEMPLATE_NAME_MAX_LENGTH}
					onChange={(event) => setName(event.target.value)}
				/>
			</div>
			<fieldset className="space-y-2">
				<legend className="mb-2 text-xs text-muted-foreground">
					What to keep
				</legend>
				<div className="grid grid-cols-2 gap-x-3 gap-y-1">
					{parts.map((part) => (
						<Label
							key={part.name}
							className="min-h-7 text-sm text-foreground pointer-coarse:min-h-11"
						>
							<Checkbox
								checked={chosen.has(part.name)}
								onCheckedChange={() => toggle(part.name)}
							/>
							{part.label}
						</Label>
					))}
				</div>
			</fieldset>
			<Label className="min-h-7 text-sm text-foreground pointer-coarse:min-h-11">
				<Checkbox
					checked={isDefault}
					onCheckedChange={(checked) => setIsDefault(checked === true)}
				/>
				{`Start each new trade in ${account.name} with it`}
			</Label>
			{save.error && (
				<p role="alert" className="text-sm text-warning">
					{save.error.message}
				</p>
			)}
			<DialogFooter>
				<Button type="button" variant="outline" onClick={onClose}>
					Cancel
				</Button>
				<Button type="submit" disabled={save.isPending || chosen.size === 0}>
					{save.isPending ? "Saving…" : "Save template"}
				</Button>
			</DialogFooter>
		</form>
	);
}

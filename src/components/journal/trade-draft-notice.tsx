import { format, isToday } from "date-fns";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { copyText } from "@/lib/copy-text";
import {
	hasDraftContent,
	type TradeDraftValues,
	tradeDraftText,
} from "@/lib/trade-draft";

function changeTime(savedAt: string) {
	const date = new Date(savedAt);
	return format(date, isToday(date) ? "HH:mm" : "d MMM, HH:mm");
}

function DiscardDraft({ onDiscard }: { onDiscard: () => void }) {
	const [isConfirming, setIsConfirming] = useState(false);
	return (
		<div className="flex flex-wrap items-center gap-2">
			<Button
				type="button"
				variant="link"
				size="sm"
				className="px-0 pointer-coarse:px-0"
				aria-expanded={isConfirming}
				onClick={() => setIsConfirming(!isConfirming)}
			>
				Discard draft
			</Button>
			{isConfirming && (
				<>
					<span className="w-full text-sm">
						Delete this draft from the device?
					</span>
					<Button
						type="button"
						variant="destructive"
						size="sm"
						onClick={() => {
							setIsConfirming(false);
							onDiscard();
						}}
					>
						Discard
					</Button>
					<Button
						type="button"
						variant="ghost"
						size="sm"
						onClick={() => setIsConfirming(false)}
					>
						Keep draft
					</Button>
				</>
			)}
		</div>
	);
}

export function TradeDraftNotice({
	savedAt,
	isUnreadable,
	onDiscard,
}: {
	savedAt: string | null;
	isUnreadable: boolean;
	onDiscard: () => void;
}) {
	if (!savedAt && !isUnreadable) return null;
	return (
		<div className="space-y-1 text-sm text-muted-foreground">
			{isUnreadable && (
				<p role="alert" className="text-warning">
					This draft cannot be read. Discard it.
				</p>
			)}
			{savedAt && !isUnreadable && (
				<output className="block">
					Draft on this device. Not in your journal yet. Last change{" "}
					{changeTime(savedAt)}.
				</output>
			)}
			<DiscardDraft onDiscard={onDiscard} />
		</div>
	);
}

export function DraftStorageAlert({
	message,
	values,
}: {
	message: string | null;
	values: TradeDraftValues;
}) {
	if (!message) return null;
	const copy = async () => {
		try {
			await copyText(tradeDraftText(values));
			toast.success("Trade copied.");
		} catch {
			toast.error("Could not copy. Select your text and copy it.");
		}
	};
	return (
		<div className="flex flex-wrap items-center justify-between gap-2">
			<p role="alert" className="text-sm text-warning">
				{message}
			</p>
			{hasDraftContent(values) && (
				<Button type="button" variant="outline" size="sm" onClick={copy}>
					Copy trade
				</Button>
			)}
		</div>
	);
}

export function TradeDraftChoice({
	savedAt,
	onContinue,
	onStartNew,
}: {
	savedAt: string | null;
	onContinue: () => void;
	onStartNew: () => void;
}) {
	return (
		<div className="space-y-3 text-sm">
			<p>
				This account has a draft on this device
				{savedAt && ` from ${changeTime(savedAt)}`}. It is not in your journal
				yet.
			</p>
			<div className="flex flex-wrap gap-2">
				<Button type="button" onClick={onContinue}>
					Continue your draft
				</Button>
				<Button type="button" variant="outline" onClick={onStartNew}>
					Start new
				</Button>
			</div>
		</div>
	);
}

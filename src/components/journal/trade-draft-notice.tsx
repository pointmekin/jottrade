import { format, isToday } from "date-fns";
import { useState } from "react";
import { Button } from "@/components/ui/button";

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
	storageError,
	onDiscard,
}: {
	savedAt: string | null;
	isUnreadable: boolean;
	storageError: string | null;
	onDiscard: () => void;
}) {
	if (!savedAt && !isUnreadable && !storageError) return null;
	return (
		<div className="space-y-1 text-sm text-muted-foreground">
			{storageError && (
				<p role="alert" className="text-warning">
					{storageError}
				</p>
			)}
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
			{(savedAt || isUnreadable) && <DiscardDraft onDiscard={onDiscard} />}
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

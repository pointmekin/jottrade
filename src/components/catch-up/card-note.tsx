import { type RefObject, useId, useLayoutEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { ReviewSaveStatus } from "@/components/reviews/review-save-status";
import { NOTE_SURFACE } from "@/components/trader-note";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { useTradeNote } from "@/hooks/use-trade-note";
import type { SaveStatus } from "@/lib/review-autosave";
import { joinNote, splitNote } from "@/lib/trade-note";
import { cn } from "@/lib/utils";

const PLACEHOLDER = "What did you see, and what did you do?";
const NOTE_LIMIT = 20_000;
const NEEDS_TRADER = new Set<SaveStatus>([
	"error",
	"conflict",
	"storage-error",
]);

type Note = ReturnType<typeof useTradeNote>;

/** The note on the card. A press opens the field at the bottom of the deck. */
export function CardNote({
	note,
	isDisabled,
	onOpen,
	openRef,
}: {
	note: Note;
	isDisabled: boolean;
	onOpen: () => void;
	openRef: RefObject<HTMLButtonElement | null>;
}) {
	const { words } = splitNote(note.fields.notes);
	const titleId = useId();
	const textId = useId();
	return (
		<div className="flex flex-col">
			<p id={titleId} className="text-sm font-medium">
				Your note
			</p>
			<button
				ref={openRef}
				type="button"
				aria-labelledby={`${titleId} ${textId}`}
				disabled={isDisabled}
				onClick={onOpen}
				className={cn(
					NOTE_SURFACE,
					"mt-2 flex min-h-11 w-full items-start px-3 py-[11px] text-left text-base",
					words ? "hover:bg-pen-wash/75" : "bg-field hover:bg-pressed",
				)}
			>
				<span
					id={textId}
					className={cn(
						"line-clamp-3 min-w-0 [overflow-wrap:anywhere] whitespace-pre-wrap",
						!words && "text-faint",
					)}
				>
					{words || PLACEHOLDER}
				</span>
			</button>
			{NEEDS_TRADER.has(note.status) && (
				<div className="mt-2 cursor-auto select-text">
					<ReviewSaveStatus
						{...note}
						retry={() => void note.flush()}
						reload={() => void note.reload()}
						serverText={note.serverFields.notes}
					/>
				</div>
			)}
		</div>
	);
}

/** In the place of the two buttons, so it is above the keyboard and the prices stay in view. */
export function NoteEditor({
	symbol,
	note,
	place,
	onClose,
}: {
	symbol: string;
	note: Note;
	place: HTMLElement;
	onClose: () => void;
}) {
	const id = useId();
	const field = useRef<HTMLTextAreaElement>(null);
	const { importText, words } = splitNote(note.fields.notes);
	useLayoutEffect(() => {
		const element = field.current;
		element?.focus({ preventScroll: true });
		element?.setSelectionRange(element.value.length, element.value.length);
	}, []);
	return createPortal(
		<div className="grid gap-2">
			<label htmlFor={id} className="text-sm font-medium">
				Your note on {symbol}
			</label>
			<Textarea
				ref={field}
				id={id}
				value={words}
				maxLength={NOTE_LIMIT - importText.length - 2}
				placeholder={PLACEHOLDER}
				className="max-h-[180px] min-h-[92px] resize-none px-3 py-2.5"
				onChange={(event) =>
					note.edit({ notes: joinNote(importText, event.target.value) })
				}
				onKeyDown={(event) => {
					const isDone =
						event.key === "Escape" ||
						(event.key === "Enter" && (event.metaKey || event.ctrlKey));
					// Enter can also choose a word in a Thai or Japanese keyboard.
					if (!isDone || event.nativeEvent.isComposing) return;
					event.preventDefault();
					onClose();
				}}
			/>
			<Button size="lg" className="h-12 text-base" onClick={onClose}>
				Save note
			</Button>
		</div>,
		place,
	);
}

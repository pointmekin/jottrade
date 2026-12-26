import { Check, Clock } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useIsOnline } from "@/hooks/use-is-online";
import { CatchUpAnswer } from "@/lib/catch-up";
import { useCatchUpDevice } from "@/lib/catch-up-store";
import { cn } from "@/lib/utils";

export const FOOT_BUTTON = "h-12 min-w-0 gap-2 text-base font-medium";
const ANSWER_CLASS =
	"transition-[background-color,color,scale,opacity] group-data-moving/deck:duration-150";
const KEY_CLASS = "hidden font-sans text-xs opacity-70 md:pointer-fine:inline";

/** The bottom of the page: always in view, and in reach of a thumb. */
export const CatchUpFoot = ({ children }: { children: ReactNode }) => (
	<footer className="w-full max-w-[552px] shrink-0 self-center px-4 pb-[calc(12px+env(safe-area-inset-bottom))]">
		{children}
	</footer>
);

export function OfflineNote() {
	if (useIsOnline()) return null;
	return (
		<output className="mb-2 block text-center text-sm text-warning">
			Offline. Keep this page open, and your answers go out when you are back.
		</output>
	);
}

/** Every swipe has a button. The button lights up when the swipe counts. */
export function AnswerButtons({
	onAnswer,
}: {
	onAnswer: (answer: CatchUpAnswer) => void;
}) {
	const knowsSwipe = useCatchUpDevice((state) => state.knowsSwipe);
	return (
		<>
			<OfflineNote />
			<div className="grid grid-cols-[1fr_1.5fr] gap-2">
				<Button
					variant="outline"
					aria-keyshortcuts="ArrowLeft"
					className={cn(
						FOOT_BUTTON,
						ANSWER_CLASS,
						"group-data-[armed=left]/deck:scale-[1.03] group-data-[armed=left]/deck:bg-pressed group-data-[armed=right]/deck:opacity-45",
					)}
					onClick={() => onAnswer(CatchUpAnswer.Later)}
				>
					<Clock aria-hidden strokeWidth={1.5} />
					Later
					<kbd aria-hidden className={KEY_CLASS}>
						←
					</kbd>
				</Button>
				<Button
					aria-keyshortcuts="ArrowRight"
					className={cn(
						FOOT_BUTTON,
						ANSWER_CLASS,
						"group-data-[armed=left]/deck:opacity-45 group-data-[armed=right]/deck:scale-[1.03]",
					)}
					onClick={() => onAnswer(CatchUpAnswer.Reviewed)}
				>
					<Check aria-hidden strokeWidth={1.5} />
					Reviewed
					<kbd aria-hidden className={KEY_CLASS}>
						→
					</kbd>
				</Button>
			</div>
			{!knowsSwipe && (
				<p className="mt-2 text-center text-sm text-muted-foreground">
					Swipe right when you are done, left for later.
				</p>
			)}
		</>
	);
}

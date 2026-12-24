import { Command } from "cmdk";
import { MicIcon, SquareIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { useSpeechInput } from "@/hooks/use-speech-input";
import { cn } from "@/lib/utils";

type Speech = ReturnType<typeof useSpeechInput>;

export function FindInput({
	query,
	onQueryChange,
	speech,
	isDisabled,
}: {
	query: string;
	onQueryChange: (query: string) => void;
	speech: Speech;
	isDisabled: boolean;
}) {
	return (
		<div className="relative shrink-0 border-b">
			{/* 16px on a phone, because iOS zooms the page into a smaller field. */}
			<Command.Input
				aria-label="Find or ask"
				placeholder="Find a trade, go to a page, or log a trade"
				value={query}
				onValueChange={onQueryChange}
				className={cn(
					"h-[46px] w-full bg-transparent pl-4 text-[16px] outline-hidden placeholder:text-faint sm:text-lg",
					speech.supported ? "pr-20 sm:pr-12" : "pr-11 sm:pr-4",
				)}
			/>
			{speech.supported && (
				<Button
					type="button"
					variant="ghost"
					size="icon"
					aria-label={speech.listening ? "Stop dictation" : "Dictate"}
					aria-pressed={speech.listening}
					disabled={isDisabled}
					className="absolute top-[5px] right-10 size-9 sm:right-1.5"
					onClick={() => (speech.listening ? speech.stop() : speech.start())}
				>
					{speech.listening ? (
						<SquareIcon className="size-3.5 fill-current text-foreground" />
					) : (
						<MicIcon className="size-4" />
					)}
				</Button>
			)}
		</div>
	);
}

export function ListeningStatus({ interim }: { interim: string }) {
	return (
		<output className="block space-y-1 border-b px-4 py-2 text-xs text-muted-foreground">
			<span className="flex items-center gap-2">
				<span className="size-2 shrink-0 rounded-full bg-warning" />
				<span className="truncate">{interim || "Listening…"}</span>
			</span>
			<span className="block">
				Most browsers send the audio to their own speech service.
			</span>
		</output>
	);
}

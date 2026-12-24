import { useEffect, useRef, useState } from "react";
import { toCommandCandidate } from "@/lib/commands/intent-schema";
import type { CommandCandidate } from "@/lib/commands/types";
import { extractCommandIntent } from "@/server/commandIntentActions";

/** What Gemini understood, or the reason why it did not. */
async function readIntent(command: string): Promise<CommandCandidate | string> {
	try {
		return (
			toCommandCandidate(await extractCommandIntent({ data: { command } })) ??
			"Gemini found no page or action in that text. Try other words."
		);
	} catch (error) {
		return error instanceof Error
			? error.message
			: "Gemini could not read that text. Try other words.";
	}
}

export function useGeminiIntent(onIntent: (intent: CommandCandidate) => void) {
	const [isInterpreting, setIsInterpreting] = useState(false);
	const [error, setError] = useState<string>();
	const request = useRef(0);
	// An answer for a closed panel must do nothing.
	useEffect(
		() => () => {
			request.current++;
		},
		[],
	);
	return {
		isInterpreting,
		error,
		cancel: () => {
			request.current++;
			setIsInterpreting(false);
			setError(undefined);
		},
		interpret: async (command: string) => {
			if (isInterpreting) return;
			const id = ++request.current;
			setIsInterpreting(true);
			setError(undefined);
			const outcome = await readIntent(command);
			if (id !== request.current) return;
			setIsInterpreting(false);
			if (typeof outcome === "string") setError(outcome);
			else onIntent(outcome);
		},
	};
}

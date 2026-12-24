import type { ReviewFields } from "./review";

/** The prompts behind "Another prompt". */
export const OTHER_PROMPTS = {
	commitmentReflection: "How did the last promise go?",
	execution: "What followed or broke the plan?",
	lesson: "What did you learn?",
	notes: "Notes",
} satisfies Partial<Record<keyof ReviewFields, string>>;

export type OtherPrompt = keyof typeof OTHER_PROMPTS;

export const OTHER_PROMPT_KEYS = Object.keys(OTHER_PROMPTS) as OtherPrompt[];

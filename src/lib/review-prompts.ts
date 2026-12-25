import { REVIEW_FIELDS, type ReviewFields } from "./review";

/** The prompts behind "Add another question". */
export const OTHER_PROMPTS = {
	commitmentReflection: "How did the last promise go?",
	execution: "What followed or broke the plan?",
	lesson: "What did you learn?",
	notes: "Notes",
} satisfies Partial<Record<keyof ReviewFields, string>>;

export type OtherPrompt = keyof typeof OTHER_PROMPTS;

export const OTHER_PROMPT_KEYS = Object.keys(OTHER_PROMPTS) as OtherPrompt[];

const PROMPTS: Record<keyof ReviewFields, string> = {
	...OTHER_PROMPTS,
	intent: "What was the plan?",
	nextAction: "Next promise",
};

/** A review as the trader reads it: each prompt, then its answer. */
export const reviewText = (fields: ReviewFields) =>
	REVIEW_FIELDS.filter((field) => fields[field])
		.map((field) => `${PROMPTS[field]}\n${fields[field]}`)
		.join("\n\n");

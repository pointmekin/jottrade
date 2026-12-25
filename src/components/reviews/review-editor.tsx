import { useId, useState } from "react";
import { Panel } from "@/components/panel";
import {
	type Review,
	type ReviewScope,
	useReviewEditor,
} from "@/hooks/use-review-editor";
import { REVIEW_FIELDS, type ReviewFields, ReviewKind } from "@/lib/review";
import {
	OTHER_PROMPT_KEYS,
	OTHER_PROMPTS,
	type OtherPrompt,
} from "@/lib/review-prompts";
import { ReviewDayNotice } from "./review-day-notice";
import { ReviewFinish } from "./review-finish";
import { NextPromise } from "./review-next-promise";
import { ReviewNumbers } from "./review-numbers";
import { AnotherPrompt } from "./review-other-prompts";
import { ReviewPromiseAnswer } from "./review-promise";
import { ReviewPrompt } from "./review-prompt";
import { ReviewTrades } from "./review-trades";
import { ReviewWeekDays } from "./review-week-days";

/** The questions about the day or week as a whole, with the text of the trader. */
function ReviewText({
	review,
	portfolioId,
	kind,
	editor,
	onEdit,
}: {
	review: Review;
	portfolioId: number;
	kind: ReviewKind;
	editor: ReturnType<typeof useReviewEditor>;
	onEdit: () => void;
}) {
	const promptsId = useId();
	const fieldId = (prompt: OtherPrompt) => `${promptsId}-${prompt}`;
	const { isComplete, isFinishing, autosave } = editor;
	const [opened, setOpened] = useState<OtherPrompt[]>([]);
	const isWeek = kind === ReviewKind.Weekly;
	const fields: ReviewFields = isComplete ? review.fields : autosave.fields;
	const isReadOnly = isComplete || isFinishing;
	const written = REVIEW_FIELDS.some((name) => fields[name]);

	const write = (field: keyof ReviewFields, value: string) => {
		onEdit();
		autosave.edit({ ...autosave.fields, [field]: value });
	};
	// A prompt that had an answer stays on the page while the trader empties it.
	const keepOpen = (prompt: OtherPrompt) =>
		setOpened((prompts) =>
			prompts.includes(prompt) ? prompts : [...prompts, prompt],
		);
	const isShown = (prompt: OtherPrompt) =>
		fields[prompt] !== "" || (!isComplete && opened.includes(prompt));
	const field = (name: keyof ReviewFields) => ({
		value: fields[name],
		readOnly: isReadOnly,
		onChange: (value: string) => write(name, value),
		onBlur: () => {
			void autosave.flush();
		},
	});
	const otherPrompt = (prompt: OtherPrompt) =>
		isShown(prompt) && (
			<ReviewPrompt
				key={prompt}
				label={OTHER_PROMPTS[prompt]}
				fieldId={fieldId(prompt)}
				onFocus={() => keepOpen(prompt)}
				{...field(prompt)}
			/>
		);
	return (
		<Panel
			heading="h3"
			title={`Look back on the ${isWeek ? "week" : "day"}`}
			description={
				isComplete
					? undefined
					: "Answer what helps you. Your text saves while you type."
			}
			className="space-y-5"
		>
			{isComplete && !written && (
				<p className="text-sm text-muted-foreground">
					You finished this review without text.
				</p>
			)}
			{(!isComplete || fields.intent) && (
				<ReviewPrompt
					label="What was the plan?"
					placeholder={`Which setups did you want to trade${isWeek ? " this week" : ""}, and with which limits?`}
					{...field("intent")}
				/>
			)}
			{OTHER_PROMPT_KEYS.map(otherPrompt)}
			{(!isComplete || fields.nextAction) && (
				<NextPromise
					review={review}
					portfolioId={portfolioId}
					kind={kind}
					prompt={field("nextAction")}
					onUse={(text) => {
						write("nextAction", text);
						void autosave.flush();
					}}
				/>
			)}
			{!isReadOnly && (
				<AnotherPrompt
					hidden={OTHER_PROMPT_KEYS.filter((prompt) => !isShown(prompt))}
					fieldId={fieldId}
					onOpen={keepOpen}
				/>
			)}
		</Panel>
	);
}

/** One column in the order of the work: the numbers, the last promise, each trade, the text, then the finish. */
export function ReviewEditor({
	review,
	...scope
}: ReviewScope & { review: Review }) {
	const { portfolioId, kind } = scope;
	const editor = useReviewEditor(review, scope);
	const { isComplete, isFinishing, autosave } = editor;
	const [hasEdited, setHasEdited] = useState(false);
	const Trades = kind === ReviewKind.Weekly ? ReviewWeekDays : ReviewTrades;
	const currency = isComplete ? review.currency : review.liveCurrency;
	const fields: ReviewFields = isComplete ? review.fields : autosave.fields;

	const { promise } = review;

	return (
		<section
			aria-label="Review"
			className="mx-auto mt-2 w-full min-w-0 max-w-[54rem] space-y-4"
		>
			<ReviewDayNotice review={review} kind={kind} fields={fields} />
			<ReviewNumbers
				review={review}
				isComplete={isComplete}
				portfolioId={portfolioId}
				kind={kind}
			/>
			{promise?.text && (
				<ReviewPromiseAnswer
					review={review}
					promise={promise}
					isComplete={isComplete}
					answer={editor.answer}
				/>
			)}
			{/* The finished review replaces the notes, so a word typed now would disappear. */}
			<fieldset disabled={isFinishing} className="min-w-0 empty:hidden">
				<Trades review={review} isComplete={isComplete} currency={currency} />
			</fieldset>
			<ReviewText
				review={review}
				portfolioId={portfolioId}
				kind={kind}
				editor={editor}
				onEdit={() => setHasEdited(true)}
			/>
			<ReviewFinish
				review={review}
				kind={kind}
				editor={editor}
				hasEdited={hasEdited}
			/>
		</section>
	);
}

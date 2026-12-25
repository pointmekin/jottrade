import { useId, useState } from "react";
import {
	type Review,
	type ReviewScope,
	useReviewEditor,
} from "@/hooks/use-review-editor";
import { type ReviewFields, ReviewKind } from "@/lib/review";
import {
	OTHER_PROMPT_KEYS,
	OTHER_PROMPTS,
	type OtherPrompt,
} from "@/lib/review-prompts";
import { ReviewDayNotice } from "./review-day-notice";
import { ReviewFinish } from "./review-finish";
import { ReviewResultLine } from "./review-heading";
import { NextPromise } from "./review-next-promise";
import { ReviewNumbers } from "./review-numbers";
import { AnotherPrompt } from "./review-other-prompts";
import { ReviewPromiseAnswer } from "./review-promise";
import { ReviewPrompt } from "./review-prompt";
import { ReviewTrades } from "./review-trades";
import { ReviewWeekDays } from "./review-week-days";

/** The numbers open above or below the button, so a long review can hide them. */
function showTop(id: string) {
	const panel = document.getElementById(id);
	const top = panel?.getBoundingClientRect().top ?? 0;
	if (top < 0 || top > window.innerHeight / 2)
		panel?.scrollIntoView({ block: "start" });
}

/** One column: the last promise, the plan, each trade, the next promise. The page gives the grid. */
export function ReviewEditor({
	review,
	isNumbersOpen,
	onNumbersOpenChange,
	...scope
}: ReviewScope & {
	review: Review;
	/** Kept by the page, so another day keeps the choice. */
	isNumbersOpen: boolean;
	onNumbersOpenChange: (isOpen: boolean) => void;
}) {
	const { portfolioId, kind } = scope;
	const numbersId = useId();
	const promptsId = useId();
	const fieldId = (prompt: OtherPrompt) => `${promptsId}-${prompt}`;
	const editor = useReviewEditor(review, scope);
	const { isComplete, isFinishing, autosave } = editor;
	const [opened, setOpened] = useState<OtherPrompt[]>([]);
	const [hasEdited, setHasEdited] = useState(false);
	const isWeek = kind === ReviewKind.Weekly;
	const unit = isWeek ? "week" : "day";
	const Trades = isWeek ? ReviewWeekDays : ReviewTrades;
	const currency = isComplete ? review.currency : review.liveCurrency;
	const fields: ReviewFields = isComplete ? review.fields : autosave.fields;
	const isReadOnly = isComplete || isFinishing;

	const write = (field: keyof ReviewFields, value: string) => {
		setHasEdited(true);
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
	const { promise } = review;

	return (
		<>
			<section
				aria-label="Review"
				className="mx-auto w-full min-w-0 max-w-[39rem] xl:row-start-2"
			>
				<ReviewResultLine
					review={review}
					isComplete={isComplete}
					currency={currency}
				/>
				<ReviewDayNotice review={review} kind={kind} fields={fields} />
				<div className="mt-6 space-y-7">
					{promise?.text && (
						<ReviewPromiseAnswer
							review={review}
							promise={promise}
							isComplete={isComplete}
							answer={editor.answer}
						/>
					)}
					{otherPrompt("commitmentReflection")}
					{(!isComplete || fields.intent) && (
						<ReviewPrompt label="What was the plan?" {...field("intent")} />
					)}
					{/* The finished review replaces the notes, so a word typed now would disappear. */}
					<fieldset disabled={isFinishing} className="min-w-0">
						<Trades
							review={review}
							isComplete={isComplete}
							currency={currency}
						/>
					</fieldset>
					{OTHER_PROMPT_KEYS.filter(
						(prompt) => prompt !== "commitmentReflection",
					).map(otherPrompt)}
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
				</div>
				<ReviewFinish
					review={review}
					editor={editor}
					hasEdited={hasEdited}
					numbers={{
						id: numbersId,
						label: `The ${unit} in numbers`,
						isOpen: isNumbersOpen,
						onOpenChange: (isOpen) => {
							onNumbersOpenChange(isOpen);
							if (isOpen) requestAnimationFrame(() => showTop(numbersId));
						},
					}}
				/>
			</section>
			<aside
				id={numbersId}
				aria-label={`The ${unit} in numbers`}
				hidden={!isNumbersOpen}
				className="mx-auto mt-8 w-full min-w-0 max-w-[39rem] md:scroll-mt-16 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:mt-1"
			>
				{isNumbersOpen && (
					<ReviewNumbers
						review={review}
						completed={isComplete}
						portfolioId={portfolioId}
						kind={kind}
					/>
				)}
			</aside>
		</>
	);
}

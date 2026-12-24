import { Button } from "@/components/ui/button";
import type { Review } from "@/hooks/use-review-editor";
import { useReviewRules } from "@/hooks/use-review-rules";
import { ReviewKind } from "@/lib/review";
import { suggestPromise } from "@/lib/review-suggestion";
import { resultInReview } from "@/lib/review-trades";
import { ReviewPrompt } from "./review-prompt";

/** A promise from what went wrong. It is the text of the app, so it is not in pen, and the trader has to choose it. */
function SuggestedPromise({
	review,
	portfolioId,
	unit,
	onUse,
}: {
	review: Review;
	portfolioId: number;
	unit: "day" | "week";
	onUse: (promise: string) => void;
}) {
	const { query } = useReviewRules(portfolioId, review.window);
	const suggestion = suggestPromise(
		review.sources.trades.map((trade) => ({
			mistake: trade.mistake,
			result: resultInReview(trade),
		})),
		query.data?.violations ?? [],
		{ currency: review.liveCurrency, unit },
	);
	if (!suggestion) return null;
	return (
		<section
			aria-label="Suggested promise"
			className="my-2 flex items-center justify-between gap-3 rounded-lg bg-secondary py-2 pr-2 pl-3 text-sm"
		>
			<div className="min-w-0">
				<p className="font-medium">{suggestion.promise}</p>
				<p className="text-xs text-muted-foreground">{suggestion.reason}</p>
			</div>
			<Button
				variant="ghost"
				className="text-foreground hover:bg-pressed"
				onClick={() => onUse(suggestion.promise)}
			>
				Use this
			</Button>
		</section>
	);
}

export function NextPromise({
	review,
	portfolioId,
	kind,
	prompt,
	onUse,
}: {
	review: Review;
	portfolioId: number;
	kind: ReviewKind;
	prompt: Pick<
		React.ComponentProps<typeof ReviewPrompt>,
		"value" | "readOnly" | "onChange" | "onBlur"
	>;
	onUse: (text: string) => void;
}) {
	const isWeek = kind === ReviewKind.Weekly;
	return (
		<ReviewPrompt
			label={`One thing to do differently ${isWeek ? "next week" : "tomorrow"}`}
			placeholder="It will be waiting in your next review."
			className="min-h-14"
			{...prompt}
		>
			{!prompt.readOnly && !prompt.value && (
				<SuggestedPromise
					review={review}
					portfolioId={portfolioId}
					unit={isWeek ? "week" : "day"}
					onUse={onUse}
				/>
			)}
		</ReviewPrompt>
	);
}

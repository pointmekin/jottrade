import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import {
	keptPromises,
	type PastPromise,
	type PromiseHistory,
} from "@/lib/promise-history";
import { ReviewKind } from "@/lib/review";
import { reviewRowLabel } from "@/lib/review-period";

const dateOf = (promise: PastPromise) =>
	reviewRowLabel(promise, new Date().toISOString());

function answerText(kept: boolean | null) {
	if (kept === null) return "No answer";
	return kept ? "Kept it" : "Did not";
}

function PromiseRow({
	promise,
	portfolioId,
}: {
	promise: PastPromise;
	portfolioId: number;
}) {
	return (
		<li>
			<Link
				to="/reviews"
				search={(previous) => ({
					...previous,
					kind: promise.kind,
					day: promise.start,
					start: promise.start,
					account: portfolioId,
				})}
				className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2 outline-none hover:bg-hover focus-visible:ring-2 focus-visible:ring-ring"
			>
				<span className="min-w-0 flex-1 space-y-0.5">
					<span className="flex justify-between gap-3">
						<span className="text-muted-foreground">{dateOf(promise)}</span>
						<span
							className={
								promise.kept === null ? "text-muted-foreground" : undefined
							}
						>
							{answerText(promise.kept)}
						</span>
					</span>
					<span className="line-clamp-3 text-pen [overflow-wrap:anywhere]">
						{promise.text}
					</span>
				</span>
				<ChevronRight aria-hidden className="size-4 shrink-0 text-faint" />
			</Link>
		</li>
	);
}

/** How many of the last promises the trader kept, and behind it each of them. */
export function KeptPromises({
	history,
	kept,
	isComplete,
	portfolioId,
}: {
	history: PromiseHistory;
	/** The answer that the page shows now. */
	kept: boolean | null;
	isComplete: boolean;
	portfolioId: number;
}) {
	const record = keptPromises(history, { kept, isComplete });
	if (!record) return null;
	const unit = record.kind === ReviewKind.Weekly ? "weekly" : "daily";
	return (
		<details className="mt-3 text-sm">
			<summary className="w-fit cursor-pointer rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:py-2">
				{`You kept ${record.kept} of your last ${record.of} ${unit} promises.`}
			</summary>
			{record.withoutAnswer > 0 && (
				<p className="mt-1 text-muted-foreground">
					{record.withoutAnswer === 1
						? "1 promise has no answer, so it does not count."
						: `${record.withoutAnswer} promises have no answer, so they do not count.`}
				</p>
			)}
			<ul
				aria-label="Your last promises"
				className="mt-2 divide-y divide-edge border-t border-edge"
			>
				{record.promises.map((promise) => (
					<PromiseRow
						key={promise.reviewId}
						promise={promise}
						portfolioId={portfolioId}
					/>
				))}
			</ul>
		</details>
	);
}

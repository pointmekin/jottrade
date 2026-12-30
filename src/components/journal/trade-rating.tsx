import { useExecutionRating } from "@/hooks/use-execution-rating";
import { MAX_EXECUTION_RATING, type Trade } from "@/lib/trade";
import { cn } from "@/lib/utils";

const RATINGS = Array.from({ length: MAX_EXECUTION_RATING + 1 }, (_, n) => n);

/** How well the trader carried out the trade. A press on the chosen number takes it away. */
export function TradeRating({ trade }: { trade: Trade }) {
	const { rating, choose, error, isOffline } = useExecutionRating(trade);
	return (
		<div>
			<fieldset>
				<legend className="text-sm font-medium">
					How well did you carry out this trade?
				</legend>
				<p className="mt-1 text-sm text-pretty text-muted-foreground">
					Rate your work, not the result. 0 is poor, 10 is as planned.
				</p>
				<div className="mt-2 grid grid-cols-11 gap-1 pointer-coarse:grid-cols-6 pointer-coarse:gap-1.5">
					{RATINGS.map((value) => (
						<button
							key={value}
							type="button"
							aria-pressed={rating === value}
							onClick={() => choose(value)}
							className={cn(
								"inline-flex h-7 items-center justify-center rounded-md bg-field text-sm tabular-nums transition-[background-color,color,box-shadow,scale] duration-150 ease-smooth hover:bg-pressed active:scale-[0.97] pointer-coarse:h-10",
								rating === value &&
									"bg-pressed font-medium inset-ring inset-ring-foreground/60",
							)}
						>
							{value}
						</button>
					))}
				</div>
			</fieldset>
			{isOffline && (
				<output className="mt-1 block text-sm text-warning">
					You are offline. The rating is not saved yet.
				</output>
			)}
			{error && (
				<p role="alert" className="mt-1 text-sm text-warning">
					The rating was not saved. {error.message}
				</p>
			)}
		</div>
	);
}

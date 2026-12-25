import { Check, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Whether the trader is done with this trade, and the button that says so. */
export function TradeReviewStatus({
	isReviewed,
	isDisabled,
	error,
	onToggle,
}: {
	isReviewed: boolean;
	isDisabled: boolean;
	error: string | undefined;
	onToggle: () => void;
}) {
	return (
		<div className="border-t border-edge pt-4">
			<div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
				<p className="flex items-center gap-1.5 text-sm">
					{isReviewed ? (
						<Check aria-hidden className="size-4 text-success" />
					) : (
						<Circle aria-hidden className="size-3.5 text-warning" />
					)}
					{isReviewed ? "Reviewed" : "Not reviewed yet"}
				</p>
				<Button
					variant={isReviewed ? "outline" : "default"}
					disabled={isDisabled}
					onClick={onToggle}
				>
					{!isReviewed && <Check aria-hidden />}
					{isReviewed ? "Mark as not reviewed" : "Mark as reviewed"}
				</Button>
			</div>
			{error && (
				<p role="alert" className="mt-2 text-sm text-warning">
					{error}
				</p>
			)}
		</div>
	);
}

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ReviewMark } from "./review-mark";

/** Whether the trader is done with this trade, and the button that says so. It stays in view while the page scrolls. */
export function TradeReviewStatus({
	isReviewed,
	isDisabled,
	error,
	onToggle,
	children,
}: {
	isReviewed: boolean;
	isDisabled: boolean;
	error: string | undefined;
	onToggle: () => void;
	/** Other actions for the trade. */
	children?: ReactNode;
}) {
	return (
		<>
			{error && (
				<p role="alert" className="mb-2 text-sm text-warning">
					{error}
				</p>
			)}
			<div className="flex items-center gap-2">
				<p className="mr-auto flex items-center gap-1.5 text-sm whitespace-nowrap">
					<ReviewMark isReviewed={isReviewed} />
					{isReviewed ? "Reviewed" : "Not reviewed"}
				</p>
				<Button
					variant={isReviewed ? "ghost" : "default"}
					disabled={isDisabled}
					onClick={onToggle}
				>
					{isReviewed ? "Mark as not reviewed" : "Mark as reviewed"}
				</Button>
				{children}
			</div>
		</>
	);
}

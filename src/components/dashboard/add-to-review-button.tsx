import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { NotebookPen } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAccounts } from "@/hooks/use-accounts";
import { useScopeSearch } from "@/hooks/use-scope-search";
import { insightReviewLine } from "@/lib/insight-review";
import { ROW_ACTION_CLASS } from "@/lib/insight-text";
import type { ScopeSearch } from "@/lib/journal-search";
import { QueryKey } from "@/lib/query-keys";
import { ReviewKind } from "@/lib/review";
import { addReviewNextAction } from "@/server/reviewActions";
import { ReviewAccountMenu } from "./review-account-menu";

export function AddToReviewButton({
	text,
	search,
	isQuiet = false,
	className = isQuiet ? ROW_ACTION_CLASS : undefined,
}: {
	text: string;
	search: Partial<ScopeSearch>;
	/** Plain text, for a button in each row of a table. */
	isQuiet?: boolean;
	className?: string;
}) {
	const router = useRouter();
	const scope = useScopeSearch();
	const navigate = useNavigate();
	const client = useQueryClient();
	const { activeAccount, group } = useAccounts();
	const portfolioId = activeAccount?.id;
	const add = useMutation({
		mutationFn: (accountId: number) => {
			const { href } = router.buildLocation({
				to: "/trades",
				search: { ...scope, ...search },
			});
			return addReviewNextAction({
				data: {
					portfolioId: accountId,
					// The numbers are of all accounts, and the review shows one.
					line: insightReviewLine(
						group ? `${text} ${group.label}.` : text,
						href,
					),
				},
			});
		},
		onSuccess: async ({ start, added }, accountId) => {
			await Promise.all(
				[QueryKey.ReviewPeriod, QueryKey.ReviewList].map((key) =>
					client.invalidateQueries({ queryKey: [key] }),
				),
			);
			toast.success(
				added
					? "Added to the next action of this week's review."
					: "This finding is already in this week's review.",
				{
					action: {
						label: "Open review",
						onClick: () =>
							navigate({
								to: "/reviews",
								search: { kind: ReviewKind.Weekly, start, account: accountId },
							}),
					},
				},
			);
		},
		onError: (error) =>
			toast.error(`Could not add to the review. ${error.message}`),
	});

	const isAsking = group !== undefined;
	const button = (
		<Button
			variant={isQuiet ? "ghost" : "outline"}
			size="sm"
			className={className}
			aria-label={`Add to next review: ${text}`}
			disabled={(portfolioId === undefined && !isAsking) || add.isPending}
			onClick={
				portfolioId === undefined ? undefined : () => add.mutate(portfolioId)
			}
		>
			{!isQuiet && <NotebookPen aria-hidden="true" />}
			{add.isPending ? "Adding..." : "Add to next review"}
		</Button>
	);
	if (!group) return button;
	return (
		<ReviewAccountMenu group={group} trigger={button} onChoose={add.mutate} />
	);
}

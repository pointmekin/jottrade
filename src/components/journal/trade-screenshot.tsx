import { useMutation } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { useState } from "react";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { deleteTradeImage } from "@/server/imageActions";

/** One saved image. Pressing it opens the full size in a new tab. */
export function TradeScreenshot({
	tradeId,
	url,
	name,
	onDeleted,
}: {
	tradeId: number;
	url: string;
	/** "Screenshot 2" */
	name: string;
	onDeleted: () => void;
}) {
	const [isOpen, setIsOpen] = useState(false);
	const remove = useMutation({
		mutationFn: () => deleteTradeImage({ data: { tradeId, url } }),
		onSuccess: () => {
			setIsOpen(false);
			onDeleted();
		},
	});
	return (
		<li className="overflow-hidden rounded-md border border-edge bg-field">
			<a
				href={url}
				target="_blank"
				rel="noreferrer"
				aria-label={`Open ${name} in full size`}
				className="block"
			>
				<img src={url} alt="" className="h-36 w-full object-cover" />
			</a>
			<div className="flex items-center justify-between gap-2 border-t border-edge py-1 pr-1 pl-3 text-sm">
				<span className="min-w-0 truncate">{name}</span>
				<AlertDialog
					open={isOpen}
					onOpenChange={(next) => {
						if (remove.isPending) return;
						if (next) remove.reset();
						setIsOpen(next);
					}}
				>
					<AlertDialogTrigger asChild>
						<Button
							type="button"
							variant="ghost"
							size="icon"
							aria-label={`Delete ${name}`}
							className="text-destructive hover:text-destructive"
						>
							<Trash2 aria-hidden />
						</Button>
					</AlertDialogTrigger>
					<AlertDialogContent className="border-border bg-popover text-popover-foreground">
						<AlertDialogHeader>
							<AlertDialogTitle>Delete this screenshot?</AlertDialogTitle>
							<AlertDialogDescription>
								The image goes away from this trade. You cannot undo this.
							</AlertDialogDescription>
						</AlertDialogHeader>
						{remove.error && (
							<p role="alert" className="text-sm text-warning">
								The screenshot was not deleted. {remove.error.message}
							</p>
						)}
						<AlertDialogFooter>
							<AlertDialogCancel disabled={remove.isPending}>
								Cancel
							</AlertDialogCancel>
							<AlertDialogAction
								variant="destructive"
								disabled={remove.isPending}
								onClick={(event) => {
									event.preventDefault();
									remove.mutate();
								}}
							>
								{remove.isPending ? "Deleting…" : "Delete screenshot"}
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			</div>
		</li>
	);
}

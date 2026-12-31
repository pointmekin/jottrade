import type { ReactNode } from "react";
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
import { useRemoveSample } from "@/hooks/use-sample-account";

export function RemoveSampleDialog({ trigger }: { trigger: ReactNode }) {
	const [isOpen, setIsOpen] = useState(false);
	const remove = useRemoveSample();
	const handleOpenChange = (next: boolean) => {
		if (remove.isPending) return;
		remove.reset();
		setIsOpen(next);
	};
	return (
		<AlertDialog open={isOpen} onOpenChange={handleOpenChange}>
			<AlertDialogTrigger asChild>{trigger}</AlertDialogTrigger>
			<AlertDialogContent className="border-border bg-popover text-popover-foreground">
				<AlertDialogHeader>
					<AlertDialogTitle>Remove the sample trades?</AlertDialogTitle>
					<AlertDialogDescription>
						This deletes the sample account with its trades, strategies, tags,
						rules and reviews. Trades and notes that you added to it go too.
						Your other accounts stay as they are, with each strategy and tag
						that their trades use.
					</AlertDialogDescription>
				</AlertDialogHeader>
				{remove.isError && (
					<p role="alert" className="text-sm text-warning">
						The sample trades were not removed. Check your connection, then try
						again.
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
							remove.mutate(undefined, { onSuccess: () => setIsOpen(false) });
						}}
					>
						{remove.isPending ? "Removing…" : "Remove sample"}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

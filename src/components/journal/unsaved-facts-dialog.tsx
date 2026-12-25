import { useBlocker } from "@tanstack/react-router";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/** Holds the arrows, and each other way to another page, while the form has changes. */
export function UnsavedFactsDialog({ isUnsaved }: { isUnsaved: boolean }) {
	const blocker = useBlocker({
		// The session is over after a sign-out, so there is nothing left to save.
		shouldBlockFn: ({ next }) => isUnsaved && next.pathname !== "/sign-in",
		enableBeforeUnload: isUnsaved,
		withResolver: true,
	});
	return (
		<AlertDialog
			open={blocker.status === "blocked"}
			onOpenChange={(isOpen) => {
				if (!isOpen) blocker.reset?.();
			}}
		>
			<AlertDialogContent className="border-border bg-popover text-popover-foreground">
				<AlertDialogHeader>
					<AlertDialogTitle>Leave without saving?</AlertDialogTitle>
					<AlertDialogDescription>
						The changes to the facts of this trade are not saved.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Keep editing</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						onClick={() => blocker.proceed?.()}
					>
						Leave without saving
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

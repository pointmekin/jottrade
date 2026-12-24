import { useRef } from "react";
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
import type { useSignOut } from "@/hooks/use-sign-out";

export function SignOutDialog({
	draftCount,
	signOut,
	cancel,
}: ReturnType<typeof useSignOut>) {
	// The dialog has no trigger, so Radix cannot return focus on close.
	const openerRef = useRef<HTMLElement | null>(null);
	const message =
		draftCount === 1
			? "1 draft on this device is not in your journal. Signing out deletes it."
			: `${draftCount} drafts on this device are not in your journal. Signing out deletes them.`;
	return (
		<AlertDialog
			open={draftCount > 0}
			onOpenChange={(open) => {
				if (!open) cancel();
			}}
		>
			<AlertDialogContent
				className="border-border bg-popover text-popover-foreground"
				onOpenAutoFocus={() => {
					openerRef.current = document.activeElement as HTMLElement | null;
				}}
				onCloseAutoFocus={(event) => {
					event.preventDefault();
					openerRef.current?.focus();
				}}
			>
				<AlertDialogHeader>
					<AlertDialogTitle>Delete drafts and sign out?</AlertDialogTitle>
					<AlertDialogDescription>{message}</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						onClick={() => {
							void signOut();
						}}
					>
						Delete drafts and sign out
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

import { Link } from "@tanstack/react-router";
import { Undo2, X } from "lucide-react";
import type { ReactNode } from "react";
import { ArchivedNotice } from "@/components/account/archived-notice";
import { ShowAmountsButton } from "@/components/hidden-amounts";
import { SampleNotice } from "@/components/sample/sample-notice";
import { Button } from "@/components/ui/button";
import { useCatchUpStore } from "@/lib/catch-up-store";

/** The cross, how much is left, and Undo. */
export function CatchUpBar({
	children,
	onUndo,
	canUndo = false,
}: {
	children?: ReactNode;
	/** Without it there is no Undo. */
	onUndo?: () => void;
	canUndo?: boolean;
}) {
	const startedFrom = useCatchUpStore((state) => state.startedFrom);
	return (
		<>
			<header className="grid h-16 w-full max-w-[552px] shrink-0 grid-cols-[88px_minmax(0,1fr)_88px] items-center self-center px-2">
				<div className="flex items-center">
					<Button asChild variant="ghost" className="size-11">
						<Link {...startedFrom} aria-label="Close Catch up">
							<X strokeWidth={1.5} />
						</Link>
					</Button>
					<ShowAmountsButton />
				</div>
				<div className="flex min-w-0 flex-col items-center gap-[3px] text-xs text-muted-foreground">
					{children}
				</div>
				{onUndo && (
					<Button
						variant="ghost"
						className="h-11 justify-self-end px-2.5 pointer-coarse:h-11 pointer-coarse:px-2.5"
						disabled={!canUndo}
						onClick={onUndo}
					>
						<Undo2 strokeWidth={1.5} />
						Undo
					</Button>
				)}
			</header>
			<SampleNotice className="w-full max-w-[552px] shrink-0 self-center md:px-4" />
			<ArchivedNotice className="w-full max-w-[552px] shrink-0 self-center md:px-4" />
		</>
	);
}

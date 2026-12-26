import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The fill and the one square corner of a comment, for text that the trader wrote. */
export const NOTE_SURFACE =
	"rounded-lg rounded-tl-none bg-pen-wash text-pen selection:bg-pen selection:text-background";

/** The words of the trader, set apart from the facts around them. */
export function TraderNote({
	label,
	className,
	children,
}: {
	/** Leave it out when a title next to the note already names it. */
	label?: string;
	className?: string;
	children: ReactNode;
}) {
	return (
		<div className={cn(NOTE_SURFACE, "min-w-0 px-3 py-2 text-base", className)}>
			{label && <p className="mb-0.5 text-xs font-medium">{label}</p>}
			<p className="[overflow-wrap:anywhere] whitespace-pre-wrap">{children}</p>
		</div>
	);
}

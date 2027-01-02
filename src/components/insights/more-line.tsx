import { ChevronDown } from "lucide-react";
import { type ReactNode, useId } from "react";
import { useWasOpened } from "@/hooks/use-was-opened";
import { cn } from "@/lib/utils";

/** The one line that opens the rest of a page. Its label names what is inside. */
export function MoreLine({
	label,
	isOpen,
	onOpenChange,
	children,
}: {
	label: string;
	isOpen: boolean;
	onOpenChange: (isOpen: boolean) => void;
	children: ReactNode;
}) {
	const panelId = useId();
	const wasOpened = useWasOpened(isOpen);
	return (
		<div className="min-w-0">
			<button
				type="button"
				aria-expanded={isOpen}
				aria-controls={panelId}
				onClick={() => onOpenChange(!isOpen)}
				className="flex min-h-10 pointer-coarse:min-h-11 w-full items-center justify-between gap-3 rounded-lg bg-card px-4 py-2 text-left text-sm hover:bg-hover"
			>
				{label}
				<ChevronDown
					aria-hidden
					strokeWidth={1.5}
					className={cn("size-4 shrink-0", isOpen && "rotate-180")}
				/>
			</button>
			<div id={panelId} hidden={!isOpen} className="pt-4">
				{wasOpened && <div className="space-y-4">{children}</div>}
			</div>
		</div>
	);
}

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
				className="flex min-h-[30px] items-center gap-1.5 rounded-md text-left text-sm text-muted-foreground hover:text-foreground pointer-coarse:min-h-10"
			>
				{label}
				<ChevronDown
					aria-hidden
					strokeWidth={1.5}
					className={cn("size-4 shrink-0", isOpen && "rotate-180")}
				/>
			</button>
			<div id={panelId} hidden={!isOpen} className="pt-4">
				{wasOpened && <div className="space-y-8">{children}</div>}
			</div>
		</div>
	);
}

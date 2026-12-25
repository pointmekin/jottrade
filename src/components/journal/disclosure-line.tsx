import { ChevronDown } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { useWasOpened } from "@/hooks/use-was-opened";
import { cn } from "@/lib/utils";

/** One line with a name and an answer. Pressing it opens the details in the same place. */
export function DisclosureLine({
	label,
	value,
	isWarning = false,
	defaultOpen = false,
	children,
}: {
	label: string;
	value: string;
	isWarning?: boolean;
	defaultOpen?: boolean;
	children: ReactNode;
}) {
	const panelId = useId();
	const [isOpen, setIsOpen] = useState(defaultOpen);
	const wasOpened = useWasOpened(isOpen);
	return (
		<div>
			<button
				type="button"
				aria-expanded={isOpen}
				aria-controls={panelId}
				onClick={() => setIsOpen(!isOpen)}
				className="flex min-h-[30px] w-full items-center justify-between gap-3 rounded-md text-left text-sm pointer-coarse:min-h-10"
			>
				<span className="text-muted-foreground">{label}</span>{" "}
				<span className="flex min-w-0 items-center gap-1.5">
					<span className={cn("text-right", isWarning && "text-warning")}>
						{value}
					</span>
					<ChevronDown
						aria-hidden
						strokeWidth={1.5}
						className={cn("size-4 shrink-0 text-faint", isOpen && "rotate-180")}
					/>
				</span>
			</button>
			<div id={panelId} hidden={!isOpen} className="pt-2 pb-4">
				{wasOpened && children}
			</div>
		</div>
	);
}

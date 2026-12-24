import { ChevronRight } from "lucide-react";
import type { ReactNode, Ref } from "react";

/** Rare fields behind one line that names them. */
export function FoldedFields({
	title,
	hint,
	isOpen,
	onToggle,
	ref,
	children,
}: {
	title: string;
	hint?: string;
	isOpen: boolean;
	onToggle?: (isOpen: boolean) => void;
	ref?: Ref<HTMLDetailsElement>;
	children: ReactNode;
}) {
	return (
		<details
			ref={ref}
			className="group"
			open={isOpen}
			onToggle={(event) => onToggle?.(event.currentTarget.open)}
		>
			<summary className="flex cursor-pointer list-none items-center gap-1.5 rounded-sm text-sm text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
				<ChevronRight className="size-4 transition-transform duration-200 group-open:rotate-90 motion-reduce:transition-none" />
				<span className="font-medium">{title}</span>
				{hint && <span className="text-xs">{hint}</span>}
			</summary>
			<div className="mt-3 space-y-3">{children}</div>
		</details>
	);
}

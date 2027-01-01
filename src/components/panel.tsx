import { type ReactNode, useId } from "react";
import { cn } from "@/lib/utils";

/** One section of a page, with its name, an edge around it, and its actions in the top right corner. */
export function Panel({
	id,
	title,
	description,
	actions,
	heading: Heading = "h2",
	label,
	className,
	children,
}: {
	/** For a section that another control goes to. It can then take the focus. */
	id?: string;
	title: string;
	/** One line that says what the section is for. */
	description?: ReactNode;
	actions?: ReactNode;
	heading?: "h2" | "h3";
	/** The name for a screen reader, when the title is not enough. */
	label?: string;
	className?: string;
	children: ReactNode;
}) {
	const titleId = useId();
	return (
		<section
			id={id}
			tabIndex={id ? -1 : undefined}
			aria-label={label}
			aria-labelledby={label ? undefined : titleId}
			className={cn(
				"min-w-0 rounded-lg bg-card p-4",
				id &&
					"scroll-mt-28 outline-none focus-visible:ring-2 focus-visible:ring-ring",
				className,
			)}
		>
			<div className="mb-3 flex flex-wrap items-start justify-between gap-x-4 gap-y-2 sm:flex-nowrap">
				<div className="min-w-0 space-y-0.5">
					<Heading id={titleId} className="text-lg font-medium">
						{title}
					</Heading>
					{description && (
						<p className="text-sm text-pretty text-muted-foreground">
							{description}
						</p>
					)}
				</div>
				{actions && (
					<div className="flex flex-wrap items-center gap-2 sm:shrink-0">
						{actions}
					</div>
				)}
			</div>
			{children}
		</section>
	);
}

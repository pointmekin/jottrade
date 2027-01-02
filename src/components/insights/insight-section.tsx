import { type ReactNode, useId } from "react";
import { cn } from "@/lib/utils";

/** One block of an Insights page. Each block is a panel. */
export function InsightSection({
	id,
	title,
	detail,
	actions,
	children,
}: {
	/** For a section that another control goes to. It can then take the focus. */
	id?: string;
	title: string;
	detail?: ReactNode;
	actions?: ReactNode;
	children: ReactNode;
}) {
	const titleId = useId();
	return (
		<section
			id={id}
			tabIndex={id ? -1 : undefined}
			aria-labelledby={titleId}
			className={cn(
				"min-w-0 space-y-2 rounded-lg bg-card p-4",
				id &&
					"scroll-mt-32 outline-none focus-visible:ring-2 focus-visible:ring-ring",
			)}
		>
			<div className="flex min-h-[30px] flex-wrap items-center justify-between gap-x-4 gap-y-1">
				<div className="min-w-0">
					<h2 id={titleId} className="text-lg font-medium">
						{title}
					</h2>
					{detail && <p className="text-xs text-muted-foreground">{detail}</p>}
				</div>
				{actions}
			</div>
			{children}
		</section>
	);
}

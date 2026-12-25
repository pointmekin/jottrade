import { type ReactNode, useId } from "react";

/** One block of an Insights page. Space separates the blocks, not lines. */
export function InsightSection({
	title,
	detail,
	actions,
	children,
}: {
	title: string;
	detail?: ReactNode;
	actions?: ReactNode;
	children: ReactNode;
}) {
	const id = useId();
	return (
		<section aria-labelledby={id} className="min-w-0 space-y-2">
			<div className="flex min-h-[30px] flex-wrap items-center justify-between gap-x-4 gap-y-1">
				<div className="min-w-0">
					<h2 id={id} className="text-xl font-medium">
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

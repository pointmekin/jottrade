import type { ReactNode } from "react";

interface SectionHeadingProps {
	title: string;
	detail?: string;
	actions?: ReactNode;
}

export function SectionHeading({
	title,
	detail,
	actions,
}: SectionHeadingProps) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<div className="min-w-0">
				<h2 className="text-base font-medium">{title}</h2>
				{detail && <p className="text-xs text-muted-foreground">{detail}</p>}
			</div>
			{actions}
		</div>
	);
}

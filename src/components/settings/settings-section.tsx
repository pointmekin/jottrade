import { type ReactNode, useId } from "react";

/** One settings page. On a phone the page bar already shows the title. */
export function SettingsSection({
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
	const titleId = useId();
	return (
		<section aria-labelledby={titleId} className="max-w-3xl space-y-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="min-w-0">
					<h2 id={titleId} className="text-lg font-medium max-md:sr-only">
						{title}
					</h2>
					{detail && <p className="text-sm text-muted-foreground">{detail}</p>}
				</div>
				{actions}
			</div>
			{children}
		</section>
	);
}

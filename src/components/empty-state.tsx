import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function EmptyField({
	className,
	children,
}: {
	className?: string;
	children: ReactNode;
}) {
	return (
		<div
			className={cn(
				"flex min-h-48 flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center",
				className,
			)}
		>
			{children}
		</div>
	);
}

interface EmptyStateProps {
	icon: LucideIcon;
	title: string;
	description: string;
	action: ReactNode;
}

export function EmptyState({
	icon: Icon,
	title,
	description,
	action,
}: EmptyStateProps) {
	return (
		<EmptyField>
			<Icon aria-hidden className="mb-4 size-6 text-muted-foreground" />
			<p className="font-medium">{title}</p>
			<p className="mt-1 max-w-sm text-sm text-muted-foreground">
				{description}
			</p>
			<div className="mt-5">{action}</div>
		</EmptyField>
	);
}

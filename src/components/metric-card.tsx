import type { ReactNode } from "react";
import { MetricLabel } from "@/components/metric-label";

interface MetricCardProps {
	label: string;
	definition?: ReactNode;
	/** The same figure as a picture. */
	bar?: ReactNode;
	value: ReactNode;
	sub?: ReactNode;
}

export function MetricCard({
	label,
	definition,
	bar,
	value,
	sub,
}: MetricCardProps) {
	return (
		<div className="min-w-0">
			{definition ? (
				<MetricLabel label={label}>{definition}</MetricLabel>
			) : (
				<p className="text-xs text-muted-foreground">{label}</p>
			)}
			<p className="mt-1 text-xl font-medium tracking-[-0.01em]">{value}</p>
			{bar}
			{sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
		</div>
	);
}

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A drawing that a screen reader hears as one sentence. */
export const Drawing = ({
	label,
	width,
	height,
	className,
	children,
}: {
	label: string;
	width: number;
	height: number;
	className?: string;
	children: ReactNode;
}) => (
	<svg
		role="img"
		aria-label={label}
		viewBox={`0 0 ${width} ${height}`}
		className={cn("h-auto w-full", className)}
	>
		{children}
	</svg>
);

export const BarTone = {
	Gain: "fill-success",
	Loss: "fill-destructive",
	Neutral: "fill-foreground",
} as const;
type BarTone = (typeof BarTone)[keyof typeof BarTone];

export type Bar = {
	name: string;
	/** The number as the app writes it. */
	shows: string;
	/** From 0 to 1. Without it, the number is not known. */
	share?: number;
	tone: BarTone;
};

export const BAR_ROW = 46;

/** A name, its number, and a bar below them that starts at zero. */
export const BarRows = ({
	bars,
	width,
	y = 0,
}: {
	bars: Bar[];
	width: number;
	y?: number;
}) =>
	bars.map(({ name, shows, share, tone }, index) => (
		<g key={name} transform={`translate(0 ${y + index * BAR_ROW})`}>
			<text y={14} className="fill-foreground text-[15px]">
				{name}
			</text>
			<text
				x={width}
				y={14}
				textAnchor="end"
				className={cn(
					"text-[15px] tabular-nums",
					share === undefined ? "fill-muted-foreground" : tone,
				)}
			>
				{shows}
			</text>
			{share === undefined ? (
				<line
					x2={width}
					y1={25}
					y2={25}
					strokeDasharray="3 5"
					className="stroke-edge"
					strokeWidth={2}
				/>
			) : (
				<rect y={22} width={width * share} height={6} rx={2} className={tone} />
			)}
		</g>
	));

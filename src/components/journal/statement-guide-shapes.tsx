import type { ReactNode } from "react";

/** The Exness button colour, so the trader recognises the button on the real page. */
const EXNESS_YELLOW = "#ffde02";
export const ACCOUNT = "# 12345678";

type Box = { x: number; y: number; width: number; height: number };

export function Label({
	x,
	y,
	children,
	size = 11,
	isQuiet = false,
	isBold = false,
	anchor,
}: {
	x: number;
	y: number;
	children: ReactNode;
	size?: number;
	isQuiet?: boolean;
	isBold?: boolean;
	anchor?: "middle" | "end";
}) {
	return (
		<text
			x={x}
			y={y}
			fontSize={size}
			fontWeight={isBold ? 600 : 400}
			textAnchor={anchor}
			className={isQuiet ? "fill-muted-foreground" : "fill-foreground"}
		>
			{children}
		</text>
	);
}

export function ExnessButton({
	x,
	y,
	width,
	height,
	children,
	isYellow = false,
}: Box & { children: string; isYellow?: boolean }) {
	return (
		<>
			<rect
				{...{ x, y, width, height }}
				rx={3}
				fill={isYellow ? EXNESS_YELLOW : undefined}
				className={isYellow ? undefined : "fill-field"}
			/>
			<text
				x={x + width / 2}
				y={y + height / 2 + 4}
				fontSize={11}
				fontWeight={500}
				textAnchor="middle"
				fill={isYellow ? "#141d22" : undefined}
				className={isYellow ? undefined : "fill-foreground"}
			>
				{children}
			</text>
		</>
	);
}

/** Marks the control to press, and moves a pointer to it. */
export function Target({ x, y, width, height }: Box) {
	return (
		<>
			<rect
				x={x - 4}
				y={y - 4}
				width={width + 8}
				height={height + 8}
				rx={6}
				fill="none"
				strokeWidth={2.5}
				className="stroke-ring motion-safe:animate-in motion-safe:fade-in motion-safe:fill-mode-both motion-safe:delay-500 motion-safe:duration-300"
			/>
			<g
				transform={`translate(${x + width / 2 + 8} ${y + height / 2 + 6}) scale(1.3)`}
			>
				<path
					d="M0 0 L0 15 L4 11.5 L6.6 17.5 L9.4 16.3 L6.8 10.4 L12 10 Z"
					strokeWidth={1.2}
					strokeLinejoin="round"
					className="fill-foreground stroke-background motion-safe:animate-in motion-safe:slide-in-from-right-16 motion-safe:slide-in-from-bottom-12 motion-safe:fill-mode-both motion-safe:duration-700"
				/>
			</g>
		</>
	);
}

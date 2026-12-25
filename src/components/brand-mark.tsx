import { MARK_BAR, MARK_BARS, MARK_DOT, MARK_SIZE } from "@/lib/brand-mark";
import { cn } from "@/lib/utils";

/** Two trade bars and a pen dot. The name stands next to it, so it says nothing itself. */
export function BrandMark({ className }: { className?: string }) {
	return (
		<svg
			aria-hidden="true"
			viewBox={`0 0 ${MARK_SIZE} ${MARK_SIZE}`}
			className={cn("size-[18px] shrink-0", className)}
		>
			{MARK_BARS.map((bar) => (
				<rect key={bar.x} {...bar} {...MARK_BAR} className="fill-foreground" />
			))}
			<circle {...MARK_DOT} className="fill-pen" />
		</svg>
	);
}

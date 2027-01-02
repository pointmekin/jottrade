/** Two or three shares of one whole. The figure next to it says the same, so a screen reader skips it. */
export function SplitBar({
	won,
	even = 0,
	lost,
}: {
	won: number;
	/** Neither won nor lost. */
	even?: number;
	lost: number;
}) {
	const parts = [
		{ key: "won", size: won, className: "bg-success" },
		{ key: "even", size: even, className: "bg-pressed" },
		{ key: "lost", size: lost, className: "bg-destructive" },
	].filter(({ size }) => size > 0);
	return (
		<span aria-hidden className="my-1.5 flex h-2 gap-0.5">
			{parts.map(({ key, size, className }) => (
				<span
					key={key}
					className={`rounded-xs ${className}`}
					style={{ flexGrow: size, flexBasis: 0 }}
				/>
			))}
		</span>
	);
}

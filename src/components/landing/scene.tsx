import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A section title at the size of a poster. The second line steps to the right. */
export function BigTitle({
	first,
	second,
	className,
	secondClassName,
}: {
	first: ReactNode;
	second?: ReactNode;
	className?: string;
	secondClassName?: string;
}) {
	return (
		<h2
			className={cn(
				"text-(length:--poster) font-medium leading-[0.98] tracking-[-0.045em]",
				className,
			)}
		>
			<span className="block text-balance">{first}</span>{" "}
			{second && (
				<span
					className={cn(
						"block text-balance md:pl-(--poster-step)",
						secondClassName,
					)}
				>
					{second}
				</span>
			)}
		</h2>
	);
}

export const Lead = ({
	className,
	children,
}: {
	className?: string;
	children: ReactNode;
}) => (
	<p
		className={cn(
			"max-w-[34rem] text-pretty text-lg/6 text-muted-foreground sm:text-[1.125rem] sm:leading-7",
			className,
		)}
	>
		{children}
	</p>
);

export const WIDTH = "mx-auto w-full max-w-[80rem] px-4 md:px-8";

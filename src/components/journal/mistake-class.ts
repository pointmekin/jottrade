import { cn } from "@/lib/utils";

/** One look for a mistake on every page. A choice changes the fill, never the size. */
export const mistakeClass = (isChosen: boolean) =>
	cn(
		"touch-area inline-flex h-7 items-center rounded-md bg-field px-2.5 text-sm transition-[background-color,color,box-shadow,scale] duration-150 ease-smooth hover:bg-pressed active:scale-[0.97] pointer-coarse:h-10 pointer-coarse:px-3",
		isChosen &&
			"bg-warning-wash text-warning inset-ring inset-ring-warning/60 hover:bg-warning-wash",
	);

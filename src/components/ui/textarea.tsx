import type * as React from "react";
import { NOTE_SURFACE } from "@/components/trader-note";

import { cn } from "@/lib/utils";

/** Longer text in the app is always the trader's own words, so it looks like a note as soon as it has text. */
function Textarea({
	className,
	// `:placeholder-shown` tells an empty field from a note, and it needs a placeholder.
	placeholder = " ",
	...props
}: React.ComponentProps<"textarea">) {
	return (
		<textarea
			data-slot="textarea"
			placeholder={placeholder}
			className={cn(
				NOTE_SURFACE,
				"flex field-sizing-content min-h-16 w-full border border-transparent px-[9px] py-1.5 text-base outline-none transition-[color,background-color,box-shadow] placeholder:text-faint placeholder-shown:bg-field focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-warning pointer-coarse:text-[1rem]",
				className,
			)}
			{...props}
		/>
	);
}

export { Textarea };

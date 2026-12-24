import type * as React from "react";

import { cn } from "@/lib/utils";

/** Longer text in the app is always the trader's own words, so it is set in pen. */
function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
	return (
		<textarea
			data-slot="textarea"
			className={cn(
				"flex field-sizing-content min-h-16 w-full rounded-md border border-input bg-background px-[9px] py-1.5 text-base text-pen outline-none transition-[color,box-shadow] selection:bg-pen-wash placeholder:text-faint focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive pointer-coarse:text-[1rem]",
				className,
			)}
			{...props}
		/>
	);
}

export { Textarea };

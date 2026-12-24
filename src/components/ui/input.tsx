import type * as React from "react";

import { FIELD_CLASS } from "@/lib/field-class";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
	return (
		<input
			type={type}
			data-slot="input"
			className={cn(
				FIELD_CLASS,
				"w-full min-w-0 outline-none transition-[color,box-shadow] selection:bg-pen-wash selection:text-foreground placeholder:text-faint file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:text-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
				"focus-visible:border-ring focus-visible:ring-ring focus-visible:ring-2",
				"aria-invalid:border-destructive",
				className,
			)}
			{...props}
		/>
	);
}

export { Input };

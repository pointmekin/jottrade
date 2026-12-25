import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { cn } from "@/lib/utils";

const FILLED =
	"bg-primary font-medium text-primary-foreground hover:bg-primary/88";
const SOFT = "bg-secondary text-secondary-foreground hover:bg-pressed";
// The border keeps it a button on a panel, where the soft fill alone does not show.
const OUTLINED = `border border-input ${SOFT}`;
const PLAIN = "text-muted-foreground hover:bg-secondary hover:text-foreground";

// Filled, outlined, soft and plain. Red is only for an action that removes something. The shadcn names stay, so that added components work.
const buttonVariants = cva(
	"inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm transition-[background-color,color] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
	{
		variants: {
			variant: {
				default: FILLED,
				destructive:
					"bg-danger font-medium text-white hover:bg-danger/88 focus-visible:ring-destructive",
				// Opens the question. The filled one answers it.
				"destructive-outline":
					"border border-destructive text-destructive hover:bg-destructive-wash",
				outline: OUTLINED,
				secondary: SOFT,
				ghost: PLAIN,
				// Replaces the filled button when going ahead breaks a rule.
				warning:
					"border border-warning font-medium text-warning hover:bg-warning-wash",
				link: "text-foreground underline-offset-4 hover:underline",
			},
			size: {
				default: "h-[30px] px-2.5 pointer-coarse:h-10 pointer-coarse:px-3.5",
				sm: "h-6 px-[7px] text-xs pointer-coarse:h-9 pointer-coarse:px-[11px] pointer-coarse:text-sm",
				lg: "h-10 px-4",
				icon: "size-[30px] pointer-coarse:size-10",
				"icon-sm": "size-6 pointer-coarse:size-9",
				"icon-lg": "size-10",
			},
		},
		defaultVariants: {
			variant: "default",
			size: "default",
		},
	},
);

function Button({
	className,
	variant = "default",
	size = "default",
	asChild = false,
	...props
}: React.ComponentProps<"button"> &
	VariantProps<typeof buttonVariants> & {
		asChild?: boolean;
	}) {
	const Comp = asChild ? Slot : "button";

	return (
		<Comp
			data-slot="button"
			data-variant={variant}
			data-size={size}
			className={cn(buttonVariants({ variant, size, className }))}
			{...props}
		/>
	);
}

export { Button, buttonVariants };

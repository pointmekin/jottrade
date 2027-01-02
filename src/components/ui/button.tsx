import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

import { cn } from "@/lib/utils";

const FILLED =
	"bg-primary font-medium text-primary-foreground hover:bg-primary/88";
// One step darker than a panel, so it shows there without a border.
const SOFT = "bg-field text-secondary-foreground hover:bg-pressed";
const PLAIN = "text-muted-foreground hover:bg-secondary hover:text-foreground";

// Filled, soft and plain. No button has a border. Red is only for an action that removes something. The shadcn names stay, so that added components work.
const buttonVariants = cva(
	"touch-area inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm transition-[background-color,color,scale] duration-150 ease-smooth active:scale-[0.97] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
	{
		variants: {
			variant: {
				default: FILLED,
				destructive:
					"bg-danger font-medium text-white hover:bg-danger/88 focus-visible:ring-destructive",
				// Opens the question. The filled one answers it.
				"destructive-outline": "text-destructive hover:bg-destructive-wash",
				outline: SOFT,
				secondary: SOFT,
				ghost: PLAIN,
				// Replaces the filled button when going ahead breaks a rule.
				warning: "bg-warning-wash font-medium text-warning hover:bg-warning/20",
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

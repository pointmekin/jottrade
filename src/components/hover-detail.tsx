import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import {
	Popover,
	PopoverAnchor,
	PopoverContent,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const CLOSE_DELAY_MS = 120;

/** A figure that explains itself on hover, on keyboard focus and on a tap. */
export function HoverDetail({
	children,
	detail,
	className,
}: {
	children: ReactNode;
	detail: ReactNode;
	className?: string;
}) {
	const id = useId();
	const [isOpen, setIsOpen] = useState(false);
	const closing = useRef<ReturnType<typeof setTimeout>>(undefined);
	const show = () => {
		clearTimeout(closing.current);
		setIsOpen(true);
	};
	// The delay lets the pointer cross the gap into the text.
	const hideSoon = () => {
		clearTimeout(closing.current);
		closing.current = setTimeout(() => setIsOpen(false), CLOSE_DELAY_MS);
	};
	useEffect(() => () => clearTimeout(closing.current), []);
	return (
		<Popover open={isOpen} onOpenChange={setIsOpen}>
			<PopoverAnchor asChild>
				<button
					type="button"
					aria-describedby={isOpen ? id : undefined}
					onPointerEnter={(event) => event.pointerType === "mouse" && show()}
					onPointerLeave={(event) =>
						event.pointerType === "mouse" && hideSoon()
					}
					onFocus={(event) =>
						event.currentTarget.matches(":focus-visible") && show()
					}
					onBlur={hideSoon}
					onClick={show}
					className={cn("touch-area rounded-md text-left", className)}
				>
					{children}
				</button>
			</PopoverAnchor>
			<PopoverContent
				id={id}
				role="tooltip"
				align="start"
				className="w-72 space-y-1 p-3 text-sm text-muted-foreground"
				onPointerEnter={show}
				onPointerLeave={hideSoon}
				onOpenAutoFocus={(event) => event.preventDefault()}
				onCloseAutoFocus={(event) => event.preventDefault()}
			>
				{detail}
			</PopoverContent>
		</Popover>
	);
}

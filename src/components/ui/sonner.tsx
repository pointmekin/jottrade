import type { CSSProperties } from "react";
import { Toaster as Sonner } from "sonner";

const TOAST_STYLE = {
	"--normal-bg": "var(--popover)",
	"--normal-text": "var(--popover-foreground)",
	"--normal-border": "var(--border)",
	"--border-radius": "var(--radius)",
} as CSSProperties;

const WARNING_ICON = "[&_[data-icon]]:text-warning";

export function Toaster() {
	return (
		<Sonner
			closeButton
			style={TOAST_STYLE}
			toastOptions={{
				classNames: { error: WARNING_ICON, warning: WARNING_ICON },
			}}
		/>
	);
}

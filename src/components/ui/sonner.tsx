import type { CSSProperties } from "react";
import { Toaster as Sonner } from "sonner";
import { useTheme } from "@/components/theme-provider";

const TOAST_STYLE = {
	"--normal-bg": "var(--popover)",
	"--normal-text": "var(--popover-foreground)",
	"--normal-border": "var(--border)",
	"--border-radius": "var(--radius)",
} as CSSProperties;

const WARNING_ICON = "[&_[data-icon]]:text-warning";

export function Toaster() {
	const { theme } = useTheme();

	return (
		<Sonner
			theme={theme}
			closeButton
			style={TOAST_STYLE}
			toastOptions={{
				classNames: { error: WARNING_ICON, warning: WARNING_ICON },
			}}
		/>
	);
}

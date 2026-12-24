import {
	CalendarDays,
	ChartNoAxesColumn,
	House,
	List,
	Pencil,
	Settings,
} from "lucide-react";
import type { ComponentType } from "react";

export type NavItem = {
	title: string;
	url: string;
	icon: ComponentType<{ className?: string }>;
	/** Other words that open the page from the command palette. */
	aliases?: string[];
};

/** The sidebar and the phone tab bar show these pages. */
export const pageItems: NavItem[] = [
	{ title: "Home", url: "/home", icon: House, aliases: ["dashboard"] },
	{ title: "Trades", url: "/trades", icon: List, aliases: ["journal"] },
	{ title: "Calendar", url: "/calendar", icon: CalendarDays },
	{ title: "Insights", url: "/insights", icon: ChartNoAxesColumn },
	{ title: "Reviews", url: "/reviews", icon: Pencil },
];

export const settingsItem: NavItem = {
	title: "Settings",
	url: "/settings",
	icon: Settings,
};

export const navItems: NavItem[] = [...pageItems, settingsItem];

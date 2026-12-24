import {
	CalendarDays,
	House,
	List,
	Pencil,
	Settings,
	Target,
} from "lucide-react";
import type { ComponentType } from "react";

export type NavItem = {
	title: string;
	url: string;
	icon: ComponentType<{ className?: string }>;
	/** Other words that open the page from the command palette. */
	aliases?: string[];
};

/** The sidebar and the phone tab bar show these pages. Insights takes the place of Strategies in #133. */
export const pageItems: NavItem[] = [
	{ title: "Home", url: "/home", icon: House, aliases: ["dashboard"] },
	{ title: "Trades", url: "/trades", icon: List, aliases: ["journal"] },
	{ title: "Calendar", url: "/calendar", icon: CalendarDays },
	{ title: "Strategies", url: "/strategies", icon: Target },
	{ title: "Reviews", url: "/reviews", icon: Pencil },
];

export const settingsItem: NavItem = {
	title: "Settings",
	url: "/settings",
	icon: Settings,
};

export const navItems: NavItem[] = [...pageItems, settingsItem];

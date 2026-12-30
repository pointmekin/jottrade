import { AccountEntryKind } from "@/lib/account-entry";
import { commandPages } from "./pages";
import {
	CommandTheme,
	IntentType,
	type RegisteredCommand,
	THEME_TITLES,
} from "./types";

export const commandRegistry: RegisteredCommand[] = [
	...commandPages.map(({ title, url, names, isSearchOnly }) => ({
		id: `nav:${url}`,
		title: `Go to ${title}`,
		aliases: names.flatMap((name) => [name, `go to ${name}`]),
		intent: { type: IntentType.Navigation, path: url },
		isSearchOnly,
	})),
	{
		id: "trade",
		title: "Log trade",
		shortcut: "N",
		aliases: ["log trade", "new trade", "buy", "sell", "long", "short"],
		intent: { type: IntentType.Trade, params: {} },
	},
	{
		id: "deposit",
		title: "Add deposit",
		aliases: ["deposit", "add deposit"],
		intent: {
			type: IntentType.AccountEntry,
			params: { kind: AccountEntryKind.Deposit },
		},
	},
	{
		id: "withdrawal",
		title: "Add withdrawal",
		aliases: ["withdraw", "withdrawal", "add withdrawal"],
		intent: {
			type: IntentType.AccountEntry,
			params: { kind: AccountEntryKind.Withdrawal },
		},
	},
	{
		id: "amounts:hide",
		title: "Hide amounts",
		aliases: ["hide amounts", "hide money", "hide balance", "privacy"],
		intent: { type: IntentType.Amounts, isHidden: true },
	},
	{
		id: "amounts:show",
		title: "Show amounts",
		aliases: ["show amounts", "show money", "show balance"],
		intent: { type: IntentType.Amounts, isHidden: false },
	},
	...Object.values(CommandTheme).map((theme) => ({
		id: `theme:${theme}`,
		title: THEME_TITLES[theme],
		aliases: [theme, `${theme} mode`, `${theme} theme`],
		intent: { type: IntentType.Theme, theme },
	})),
];

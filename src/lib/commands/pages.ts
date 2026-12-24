import { insightsPages } from "@/lib/insights-pages";
import { navItems } from "@/lib/nav-items";
import { settingsPages } from "@/lib/settings-pages";

type CommandPage = {
	title: string;
	url: string;
	names: string[];
	/** Left out of the list while the field is empty, to keep that list short. */
	isSearchOnly?: boolean;
};

const mainPages: CommandPage[] = navItems.map(({ title, url, aliases }) => ({
	title,
	url,
	names: [title.toLowerCase(), ...(aliases ?? [])],
}));
const mainNames = new Set(mainPages.flatMap((page) => page.names));

/** Every page that Find or ask can open, by text or through Gemini. */
export const commandPages: CommandPage[] = [
	...mainPages,
	...insightsPages.map(({ title, url }) => {
		const name = title.toLowerCase();
		return {
			title: `Insights: ${title}`,
			url,
			names: [name, `insights ${name}`, `insights: ${name}`],
			isSearchOnly: true,
		};
	}),
	...settingsPages.map(({ title, url }) => {
		const name = title.toLowerCase();
		return {
			title: `Settings: ${title}`,
			url,
			// "reviews" alone stays the name of the main page.
			names: [name, `settings ${name}`, `settings: ${name}`].filter(
				(each) => !mainNames.has(each),
			),
			isSearchOnly: true,
		};
	}),
];

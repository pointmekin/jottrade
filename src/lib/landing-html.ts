/**
 * The landing page is complete without its scripts, so they wait for the text and the font.
 * TanStack Start has no option for the priority of a preload.
 */
export const lowerScriptPriority = (html: string) =>
	html.replaceAll(
		'<link rel="modulepreload"',
		'<link rel="modulepreload" fetchpriority="low"',
	);

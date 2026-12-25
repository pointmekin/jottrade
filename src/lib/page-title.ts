/** The title of the browser tab. A screen reader says it when a page opens. */
export const pageTitle = (page: string) => () => ({
	meta: [{ title: `${page} · JotTrade` }],
});

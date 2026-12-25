/**
 * The mark: two trade bars and a pen dot. This is its only source. `BrandMark` draws it in the app,
 * and `npm run icons` draws the files in `public/` from it. After a change, run `npm run icons`.
 */
export const MARK_SIZE = 18;
export const MARK_BARS = [
	{ x: 1.5, y: 2 },
	{ x: 7, y: 7 },
] as const;
export const MARK_BAR = { width: 4, height: 9, rx: 1 } as const;
export const MARK_DOT = { cx: 14.7, cy: 4.3, r: 2.3 } as const;

/** Files cannot read the theme, so these repeat `ground`, `ink` and `pen` of `src/styles.css`. A test compares them. */
export const MARK_COLORS = {
	dark: { ground: "#131313", ink: "#e4e4e4", pen: "#9aa8ec" },
	light: { ground: "#ffffff", ink: "#1a1a1a", pen: "#4054c4" },
} as const;

/** The middle of the drawing, which is not the middle of its box. */
const MARK_CENTER = { x: 9.25, y: 9 };

const attributes = (values: Record<string, number>) =>
	Object.entries(values)
		.map(([name, value]) => `${name}="${value}"`)
		.join(" ");

const markShapes = [
	...MARK_BARS.map(
		(bar) => `<rect class="ink" ${attributes({ ...bar, ...MARK_BAR })}/>`,
	),
	`<circle class="pen" ${attributes(MARK_DOT)}/>`,
].join("");

const fills = ({ ink, pen }: { ink: string; pen: string }) =>
	`.ink{fill:${ink}}.pen{fill:${pen}}`;

/** The icon of the browser tab. It has no tile, and follows the theme of the browser. */
export const faviconSvg = () =>
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_SIZE} ${MARK_SIZE}"><style>${fills(MARK_COLORS.light)}@media (prefers-color-scheme:dark){${fills(MARK_COLORS.dark)}}</style>${markShapes}</svg>\n`;

/** The mark on a dark tile. `share` is the part of the tile that the mark fills, and `radius` the part that is a round corner. */
export function tileSvg({ share, radius }: { share: number; radius: number }) {
	const size = MARK_SIZE / share;
	const left = MARK_CENTER.x - size / 2;
	const top = MARK_CENTER.y - size / 2;
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${size} ${size}"><style>${fills(MARK_COLORS.dark)}</style><rect ${attributes({ x: left, y: top, width: size, height: size, rx: size * radius })} fill="${MARK_COLORS.dark.ground}"/>${markShapes}</svg>`;
}

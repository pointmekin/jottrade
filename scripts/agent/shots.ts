import { z } from "zod";

export const Viewport = { Desktop: "desktop", Phone: "phone" } as const;
export const ShotTheme = { Dark: "dark", Light: "light" } as const;

export const VIEWPORT_SIZE = {
	[Viewport.Desktop]: { width: 1440, height: 900 },
	[Viewport.Phone]: { width: 390, height: 844 },
};

const own = z.strictObject({
	role: z.string().optional(),
	name: z.string().optional(),
	label: z.string().optional(),
	text: z.string().optional(),
	css: z.string().optional(),
	/** Match the whole name, label or text. */
	exact: z.boolean().optional(),
});

const targetFields = own.extend({ within: own.optional() });
type TargetFields = z.infer<typeof own>;

const hasOneHandle = ({ role, label, text, css }: TargetFields) =>
	[role, label, text, css].filter((handle) => handle !== undefined).length ===
	1;

const targetSchema = targetFields.refine(
	(target) =>
		hasOneHandle(target) && (!target.within || hasOneHandle(target.within)),
	"A target needs exactly one of role, label, text or css.",
);

const stepSchema = z.union([
	z.strictObject({ click: targetSchema }),
	z.strictObject({ hover: targetSchema }),
	z.strictObject({ fill: targetSchema, value: z.string() }),
	z.strictObject({ choose: targetSchema, option: z.string() }),
	/** `file` starts at the root of the repository. */
	z.strictObject({ upload: targetSchema, file: z.string() }),
	z.strictObject({ press: z.string() }),
	z.strictObject({ see: targetSchema }),
	z.strictObject({ gone: targetSchema }),
]);

const name = z
	.string()
	.regex(/^[a-z0-9-]+$/, "Use lower-case letters, digits and hyphens.");

const shotSchema = z.strictObject({
	name,
	path: z.string().startsWith("/"),
	/** A seed user, the user of a scenario, or null for a visitor. */
	user: z.string().nullable(),
	viewports: z.array(z.enum(Viewport)).min(1).default([Viewport.Desktop]),
	themes: z.array(z.enum(ShotTheme)).min(1).default([ShotTheme.Dark]),
	steps: z.array(stepSchema).default([]),
	/** The steps on the base commit, when a control had another name there. */
	baseSteps: z.array(stepSchema).optional(),
	/** The base has no such screen, so there is no "before". */
	isNew: z.boolean().default(false),
	fullPage: z.boolean().default(false),
});

const shotListSchema = z
	.strictObject({
		name,
		scenarios: z.array(z.string()).default([]),
		shots: z.array(shotSchema).min(1),
	})
	.refine(
		({ shots }) =>
			new Set(shots.map((shot) => shot.name)).size === shots.length,
		"Two shots have the same name.",
	);

export type Target = z.infer<typeof targetSchema>;
export type Step = z.infer<typeof stepSchema>;
export type ShotList = z.infer<typeof shotListSchema>;
type Shot = ShotList["shots"][number];

/** One picture: a shot at one size in one theme. */
export type Frame = Pick<Shot, "path" | "user" | "fullPage" | "isNew"> & {
	id: string;
	viewport: Shot["viewports"][number];
	theme: Shot["themes"][number];
	steps: Step[];
	baseSteps: Step[];
};

export function parseShotList(source: string): ShotList {
	const result = shotListSchema.safeParse(JSON.parse(source));
	if (result.success) return result.data;
	throw new Error(
		`The shots file is not valid.\n${z.prettifyError(result.error)}`,
	);
}

export function framesOf(list: ShotList): Frame[] {
	return list.shots.flatMap((shot) =>
		shot.viewports.flatMap((viewport) =>
			shot.themes.map((theme) => ({
				id: `${shot.name}-${viewport}-${theme}`,
				path: shot.path,
				user: shot.user,
				fullPage: shot.fullPage,
				isNew: shot.isNew,
				viewport,
				theme,
				steps: shot.steps,
				baseSteps: shot.baseSteps ?? shot.steps,
			})),
		),
	);
}

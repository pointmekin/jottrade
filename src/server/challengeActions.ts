import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { loadChallenge, loadChallengeStart } from "@/db/challenge";
import { analysisScopeSchema } from "@/lib/analysis-scope";
import { challengeFormSchema } from "@/lib/challenge-form";
import { authMiddleware } from "./auth-middleware";

const challengeSchema = z
	.object({
		portfolioId: z.number().int().positive(),
		form: challengeFormSchema,
	})
	.extend(analysisScopeSchema.pick({ timeZone: true }).shape);

/** How the limits of a prop challenge go on the past trading days of one account. Nothing is saved. */
export const getChallenge = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(challengeSchema)
	.handler(({ data, context }) =>
		loadChallenge(context.userId, data, data.form),
	);

/** One start of `getChallenge`, with its days and trades. */
export const getChallengeStart = createServerFn({ method: "GET" })
	.middleware([authMiddleware])
	.validator(challengeSchema.extend({ day: z.iso.date() }))
	.handler(({ data, context }) =>
		loadChallengeStart(context.userId, data, data.form, data.day),
	);

export type ChallengeResult = Awaited<ReturnType<typeof getChallenge>>;
export type ChallengeStartDetail = NonNullable<
	Awaited<ReturnType<typeof getChallengeStart>>
>;

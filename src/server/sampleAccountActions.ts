import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { openSample, removeSample } from "@/db/sample-account";
import { isNamedTimeZone } from "@/lib/date";
import { authMiddleware } from "./auth-middleware";

export const openSampleAccount = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.validator(
		z.object({
			timeZone: z.string().refine(isNamedTimeZone, "Invalid IANA timezone"),
		}),
	)
	.handler(async ({ data, context }) => ({
		accountId: await openSample(context.userId, data.timeZone),
	}));

export const removeSampleAccount = createServerFn({ method: "POST" })
	.middleware([authMiddleware])
	.handler(async ({ context }) => {
		await removeSample(context.userId);
	});

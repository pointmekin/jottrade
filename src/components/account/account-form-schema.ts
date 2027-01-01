import * as z from "zod";
import { AccountKind } from "@/lib/account";
import {
	checkOverallLimit,
	OverallLimitKind,
	OverallLimitStop,
} from "@/lib/overall-limit";
import { isLimitInsideBalance, LIMIT_ABOVE_BALANCE } from "@/lib/prop-limits";
import { BreakevenUnit, breakevenWithinSchema } from "@/lib/trade-outcome";
import { positiveDecimal } from "@/lib/trade-risk-schema";

// The server stores an empty amount as "no limit".
const amount = z.union([z.literal(""), positiveDecimal]);

export const accountFormSchema = z
	.object({
		name: z
			.string()
			.trim()
			.min(1, "Name is required")
			.max(64, "Keep the name under 64 characters"),
		description: z
			.string()
			.trim()
			.max(500, "Keep the description under 500 characters"),
		kind: z.enum([AccountKind.Real, AccountKind.Demo]),
		currency: z.string().length(3),
		startingBalance: amount,
		overallLossLimit: amount,
		profitTarget: amount,
		overallLimitKind: z.enum(OverallLimitKind),
		overallLimitStop: z.union([z.literal(""), z.enum(OverallLimitStop)]),
		overallLimitStopBalance: z.string().trim(),
		breakevenWithin: breakevenWithinSchema,
		breakevenUnit: z.enum(BreakevenUnit),
	})
	.refine(isLimitInsideBalance, LIMIT_ABOVE_BALANCE)
	.superRefine(checkOverallLimit);

export type AccountFormValues = z.infer<typeof accountFormSchema>;

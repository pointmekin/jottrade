import { z } from "zod";

const decimal = z.string().regex(/^[+-]?\d+(?:\.\d+)?$/);
const id = z.string().regex(/^\d+$/);
const time = z.string().transform((value, context) => {
	const parsed = new Date(value);
	if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
	context.addIssue({ code: "custom", message: "Invalid time" });
	return z.NEVER;
});

export const accessPointSchema = z.object({ access_point: z.url() });

export const accountSchema = z.object({
	account_id: id,
	account_type: z.string(),
	account_name: z.string().optional(),
	is_demo: z.boolean(),
	settings: z.object({
		currency: z.string().regex(/^[A-Z]{3}$/),
		leverage: z.string().optional(),
	}),
});
export type ExnessAccount = z.infer<typeof accountSchema>;

export const instrumentsSchema = z.object({ instruments: z.array(z.string()) });

export const limitsSchema = z.object({
	limits: z.object({
		rest: z.object({
			methods: z.array(
				z.object({
					api_operation_id: z.string(),
					limits: z
						.object({
							history_range_days: z.number().positive().optional(),
							history_age_days: z.number().positive().optional(),
						})
						.optional(),
				}),
			),
		}),
	}),
});

export const snapshotSchema = z.object({
	account_state: z.object({
		balance: decimal,
		equity: decimal,
		used_margin: decimal,
	}),
	positions: z.array(
		z.object({
			position_id: id,
			direction: z.enum(["buy", "sell"]),
			instrument: z.string(),
			volume: decimal,
			open_price: decimal.optional(),
			create_time: time,
		}),
	),
});
export type ExnessSnapshot = z.infer<typeof snapshotSchema>;

const page = <T extends z.ZodType>(item: T) =>
	z.object({
		items: z.array(item),
		has_more: z.boolean().optional(),
		next_cursor: z.string().optional(),
	});

export const dealsPageSchema = page(
	z.object({
		event_time: time,
		deal: z.object({
			deal_id: id,
			order_id: id.optional(),
			position_id: id.optional(),
			type: z.string(),
			direction: z.enum(["buy", "sell"]).optional(),
			instrument: z.string().optional(),
			volume: decimal.optional(),
			price: decimal.optional(),
			profit: z.object({ amount: decimal.optional() }).optional(),
			commission: decimal.optional(),
		}),
	}),
);
export type ExnessDeal = z.infer<typeof dealsPageSchema>["items"][number];

export const ordersPageSchema = page(
	z.object({
		order: z.object({
			order_id: id,
			stop_loss_price: decimal.nullish(),
			take_profit_price: decimal.nullish(),
			reason: z.string().optional(),
		}),
	}),
);
export type ExnessOrder = z.infer<
	typeof ordersPageSchema
>["items"][number]["order"];

export const conditionsSchema = z.object({
	quote_currency: z.string().optional(),
	contract_size: decimal.nullish(),
});

const candleSide = z.object({ close: z.number().positive() });
export const candlesSchema = z.object({
	candles: z.array(z.object({ time, bid: candleSide, ask: candleSide })),
});

const price = z.number().positive();
export const candleHistorySchema = z.object({
	candles: z.array(
		z.object({ time, open: price, high: price, low: price, close: price }),
	),
});

export const errorSchema = z.object({
	code: z.number().optional(),
	error_message: z.string().optional(),
	cloudflare_error: z.boolean().optional(),
});

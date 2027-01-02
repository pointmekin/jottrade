import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { hourLabel, isNamedTimeZone, previousDayKey } from "@/lib/date";
import { FIELD_CLASS } from "@/lib/field-class";
import { invalidateTradingDayQueries } from "@/lib/query-keys";
import {
	type DayClock,
	dayEndExample,
	deviceClock,
	isSameClock,
	MIDNIGHT,
	tradingDay,
} from "@/lib/trading-day";
import {
	type getReviewPreferences,
	updateReviewPreferences,
} from "@/server/reviewPreferenceActions";
import { DayChangePreview } from "./day-change-preview";

const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

/** With the default, two time zones are in use. The numbers stay as they are, so the page says which is where. */
function TwoZonesNote({ timeZone }: { timeZone: string }) {
	const device = deviceClock().timeZone;
	if (device === timeZone) return null;
	return (
		<p>
			Today on Home, reviews and rules use {timeZone}. Calendar, Trades and
			Insights use the time zone of this device, {device}. With another hour
			than midnight, every page uses {timeZone}.
		</p>
	);
}

function DayEndField({
	day,
	isZoneValid,
	onChange,
}: {
	day: DayClock;
	isZoneValid: boolean;
	onChange: (dayEndsAt: number) => void;
}) {
	const id = useId();
	const { timeZone, dayEndsAt } = day;
	const example =
		isZoneValid &&
		dayEndExample(dayEndsAt, previousDayKey(tradingDay(new Date(), day)));
	return (
		<div className="space-y-1.5">
			<label className="block text-xs text-muted-foreground" htmlFor={id}>
				My trading day ends at
			</label>
			<select
				id={id}
				aria-describedby={`${id}-example`}
				className={`block ${FIELD_CLASS}`}
				value={dayEndsAt}
				onChange={(event) => onChange(Number(event.target.value))}
			>
				{HOURS.map((hour) => (
					<option key={hour} value={hour}>
						{hour === MIDNIGHT ? "Midnight" : hourLabel(hour)}
					</option>
				))}
			</select>
			<div
				id={`${id}-example`}
				className="space-y-1.5 text-sm text-muted-foreground"
			>
				{example && <p>{example}</p>}
				{isZoneValid && dayEndsAt === MIDNIGHT && (
					<TwoZonesNote timeZone={timeZone} />
				)}
			</div>
		</div>
	);
}

export function PreferenceForm({
	portfolioId,
	timezone,
	weekStartsOn,
	dayEndsAt,
}: { portfolioId: number } & Awaited<ReturnType<typeof getReviewPreferences>>) {
	const zoneId = useId();
	const weekId = useId();
	const saved = {
		timeZone: timezone ?? deviceClock().timeZone,
		dayEndsAt,
	};
	const [zone, setZone] = useState(saved.timeZone);
	const [dayEnd, setDayEnd] = useState(saved.dayEndsAt);
	const [week, setWeek] = useState<0 | 1>(weekStartsOn === 0 ? 0 : 1);
	const queryClient = useQueryClient();
	const next = { timeZone: zone.trim(), dayEndsAt: dayEnd };
	const isZoneValid = next.timeZone !== "" && isNamedTimeZone(next.timeZone);
	const isDayTouched = timezone === null || !isSameClock(saved, next);
	const mutation = useMutation({
		mutationFn: () =>
			updateReviewPreferences({
				data: {
					portfolioId,
					weekStartsOn: week,
					// Another tab can have saved a new day, so a day that nobody touched is not sent.
					...(isDayTouched && { timezone: next.timeZone, dayEndsAt: dayEnd }),
				},
			}),
		onSuccess: ({ rulesVersion }) => {
			toast.success("Review preferences saved", {
				description: rulesVersion
					? `Your trading rules are now version ${rulesVersion}, with the new day.`
					: undefined,
			});
			return invalidateTradingDayQueries(queryClient);
		},
	});
	const isDayMoved =
		!isSameClock(saved, next) &&
		(saved.dayEndsAt !== MIDNIGHT || dayEnd !== MIDNIGHT);
	return (
		<section className="max-w-3xl space-y-4 rounded-lg bg-card p-4">
			<h2 className="text-lg font-medium">Account review preferences</h2>
			<div className="space-y-1.5">
				<label className="block text-xs text-muted-foreground" htmlFor={zoneId}>
					IANA timezone
				</label>
				<Input
					id={zoneId}
					value={zone}
					aria-invalid={!isZoneValid}
					aria-describedby={isZoneValid ? undefined : `${zoneId}-error`}
					onChange={(event) => setZone(event.target.value)}
					placeholder="Asia/Bangkok"
				/>
				{!isZoneValid && (
					<p id={`${zoneId}-error`} className="text-sm text-warning">
						Your trading day needs a time zone, such as Asia/Bangkok or
						America/New_York.
					</p>
				)}
			</div>
			<DayEndField day={next} isZoneValid={isZoneValid} onChange={setDayEnd} />
			<div className="space-y-1.5">
				<label className="block text-xs text-muted-foreground" htmlFor={weekId}>
					Week starts on
				</label>
				<select
					id={weekId}
					className={`block ${FIELD_CLASS}`}
					value={week}
					onChange={(event) => setWeek(event.target.value === "0" ? 0 : 1)}
				>
					<option value={1}>Monday</option>
					<option value={0}>Sunday</option>
				</select>
			</div>
			{isDayMoved && isZoneValid && (
				<DayChangePreview portfolioId={portfolioId} saved={saved} next={next} />
			)}
			<Button
				disabled={mutation.isPending || !isZoneValid}
				onClick={() => mutation.mutate()}
			>
				{mutation.isPending ? "Saving..." : "Save review preferences"}
			</Button>
			<p className="text-sm text-muted-foreground">
				Finished reviews keep the time zone and the dates that they were made
				with.
			</p>
			{mutation.isError && (
				<p role="alert" className="text-warning">
					{mutation.error.message}
				</p>
			)}
		</section>
	);
}

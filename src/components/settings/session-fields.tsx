import { X } from "lucide-react";
import { type ReactNode, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FIELD_CLASS } from "@/lib/field-class";
import { deviceClock } from "@/lib/trading-day";
import {
	MARKET_ZONES,
	SESSION_NAME_LIMIT,
	type SessionWindow,
	zoneLabel,
} from "@/lib/trading-session";
import { cn } from "@/lib/utils";

const MARKETS = new Set(MARKET_ZONES.map(({ timeZone }) => timeZone));

const otherZones = () =>
	Intl.supportedValuesOf("timeZone").filter((zone) => !MARKETS.has(zone));

function ZoneOptions({ value }: { value: string }) {
	const device = deviceClock().timeZone;
	const others = otherZones();
	return (
		<>
			{!MARKETS.has(device) && (
				<option value={device}>{`${zoneLabel(device)} (this device)`}</option>
			)}
			{MARKET_ZONES.map(({ timeZone, label }) => (
				<option key={timeZone} value={timeZone}>
					{label}
				</option>
			))}
			<optgroup label="More time zones">
				{/* A browser can have another name for a zone that a different browser saved. */}
				{!MARKETS.has(value) && !others.includes(value) && (
					<option value={value}>{value}</option>
				)}
				{others
					.filter((zone) => zone !== device)
					.map((zone) => (
						<option key={zone} value={zone}>
							{zone.replaceAll("_", " ")}
						</option>
					))}
			</optgroup>
		</>
	);
}

function Field({
	label,
	isFirst,
	className,
	children,
}: {
	label: string;
	isFirst: boolean;
	className?: string;
	children: (id: string) => ReactNode;
}) {
	const id = useId();
	return (
		<div className={cn("min-w-0 space-y-1", className)}>
			<label
				htmlFor={id}
				className={cn(
					"block text-xs text-muted-foreground",
					!isFirst && "md:sr-only",
				)}
			>
				{label}
			</label>
			{children(id)}
		</div>
	);
}

export type SessionProblem = { field?: PropertyKey; message: string };

/** One session. On a phone each time has half of the width, and the zone has its own line. */
export function SessionFields({
	session,
	isFirst,
	canRemove,
	problems,
	onChange,
	onRemove,
}: {
	session: SessionWindow;
	isFirst: boolean;
	canRemove: boolean;
	problems: SessionProblem[];
	onChange: (patch: Partial<SessionWindow>) => void;
	onRemove: () => void;
}) {
	const errorId = useId();
	const name = session.name.trim() || "the new session";
	/** A problem of the whole session is one with its times. */
	const errorOf = (...fields: (keyof SessionWindow | undefined)[]) =>
		problems.some(({ field }) => fields.some((each) => each === field))
			? { "aria-invalid": true, "aria-describedby": errorId }
			: {};
	return (
		<li className="py-3 first:pt-0">
			<fieldset className="grid grid-cols-2 gap-2 md:grid-cols-[minmax(0,1fr)_7rem_7rem_12rem_auto] md:items-end">
				<legend className="sr-only">{session.name || "New session"}</legend>
				<Field
					label="Name"
					isFirst={isFirst}
					className="max-md:col-start-1 max-md:col-end-3 max-md:row-start-1 max-md:pr-12"
				>
					{(id) => (
						<Input
							id={id}
							value={session.name}
							maxLength={SESSION_NAME_LIMIT}
							placeholder="First hour New York"
							autoFocus={!session.name}
							{...errorOf("name")}
							onChange={(event) => onChange({ name: event.target.value })}
						/>
					)}
				</Field>
				<Field label="Starts" isFirst={isFirst}>
					{(id) => (
						<Input
							id={id}
							type="time"
							value={session.startsAt}
							{...errorOf("startsAt", undefined)}
							onChange={(event) => onChange({ startsAt: event.target.value })}
						/>
					)}
				</Field>
				<Field label="Ends" isFirst={isFirst}>
					{(id) => (
						<Input
							id={id}
							type="time"
							value={session.endsAt}
							{...errorOf("endsAt", undefined)}
							onChange={(event) => onChange({ endsAt: event.target.value })}
						/>
					)}
				</Field>
				<Field label="Clock of" isFirst={isFirst} className="max-md:col-span-2">
					{(id) => (
						<select
							id={id}
							className={cn(
								FIELD_CLASS,
								"block w-full min-w-0 aria-invalid:border-warning",
							)}
							value={session.timeZone}
							{...errorOf("timeZone")}
							onChange={(event) => onChange({ timeZone: event.target.value })}
						>
							<ZoneOptions value={session.timeZone} />
						</select>
					)}
				</Field>
				<Button
					type="button"
					variant="ghost"
					size="icon"
					aria-label={`Remove ${name}`}
					disabled={!canRemove}
					onClick={onRemove}
					className="max-md:col-start-2 max-md:row-start-1 max-md:self-end max-md:justify-self-end"
				>
					<X />
				</Button>
			</fieldset>
			{problems.length > 0 && (
				<p id={errorId} role="alert" className="mt-2 text-sm text-warning">
					{[...new Set(problems.map(({ message }) => message))].join(" ")}
				</p>
			)}
		</li>
	);
}

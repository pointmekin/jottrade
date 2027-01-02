import { Plus } from "lucide-react";
import { type FormEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
	useSaveSessions,
	useTradingSessions,
} from "@/hooks/use-trading-sessions";
import { newId } from "@/lib/new-id";
import { deviceClock } from "@/lib/trading-day";
import {
	DEFAULT_SESSIONS,
	SESSION_LIMIT,
	type SessionWindow,
	sessionListSchema,
} from "@/lib/trading-session";
import { SessionFields } from "./session-fields";
import { SettingsSection } from "./settings-section";

function SessionsForm({ saved }: { saved: SessionWindow[] }) {
	/** Empty until the first change, so an untouched form follows a list that another device saved. */
	const [draft, setDraft] = useState<SessionWindow[]>();
	const sessions = draft ?? saved;
	const [isChecked, setIsChecked] = useState(false);
	const form = useRef<HTMLFormElement>(null);
	const addButton = useRef<HTMLButtonElement>(null);
	const save = useSaveSessions();
	const issues = isChecked
		? (sessionListSchema.safeParse(sessions).error?.issues ?? [])
		: [];

	const change = (next: SessionWindow[]) => {
		save.reset();
		setDraft(next);
	};
	const submit = (event: FormEvent) => {
		event.preventDefault();
		const { data } = sessionListSchema.safeParse(sessions);
		setIsChecked(true);
		if (data) {
			save.mutate(data, {
				onSuccess: () => {
					setDraft((current) => (current === draft ? undefined : current));
					toast.success("Sessions saved");
				},
			});
			return;
		}
		requestAnimationFrame(() =>
			form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus(),
		);
	};
	const add = () =>
		change([
			...sessions,
			{
				key: newId(),
				name: "",
				startsAt: "",
				endsAt: "",
				timeZone: sessions.at(-1)?.timeZone ?? deviceClock().timeZone,
			},
		]);

	return (
		<form ref={form} noValidate onSubmit={submit} className="space-y-4">
			<ul className="divide-y divide-border md:divide-y-0">
				{sessions.map((session, index) => (
					<SessionFields
						key={session.key}
						session={session}
						isFirst={index === 0}
						canRemove={sessions.length > 1}
						problems={issues
							.filter(({ path }) => path[0] === index)
							.map(({ path, message }) => ({ field: path[1], message }))}
						onChange={(patch) =>
							change(
								sessions.map((each) =>
									each.key === session.key ? { ...each, ...patch } : each,
								),
							)
						}
						onRemove={() => {
							change(sessions.filter(({ key }) => key !== session.key));
							// The pressed button is gone, so a keyboard needs a place to go on from.
							requestAnimationFrame(() =>
								addButton.current?.focus({ preventScroll: true }),
							);
						}}
					/>
				))}
			</ul>
			<div className="flex flex-wrap gap-2">
				<Button
					ref={addButton}
					type="button"
					variant="outline"
					disabled={sessions.length >= SESSION_LIMIT}
					onClick={add}
				>
					<Plus />
					Add session
				</Button>
				<Button
					type="button"
					variant="ghost"
					onClick={() => change(DEFAULT_SESSIONS)}
				>
					Fill in the JotTrade sessions
				</Button>
			</div>
			<div className="flex flex-wrap items-center gap-3">
				<Button type="submit" disabled={save.isPending}>
					{save.isPending ? "Saving…" : "Save sessions"}
				</Button>
				{save.error && (
					<p role="alert" className="text-sm text-warning">
						The sessions were not saved. {save.error.message}
					</p>
				)}
			</div>
		</form>
	);
}

export function TradingSessionsSettings() {
	const { data, isError, isPending, refetch } = useTradingSessions();
	return (
		<SettingsSection title="Trading sessions" isPanel>
			<div className="max-w-prose space-y-2 text-sm text-muted-foreground">
				<p>
					Insights groups your trades by the session of their entry. This list
					is for all your accounts.
				</p>
				<p>
					A session follows the clock of its city, also in summer. It can go
					past midnight. A trade outside your sessions is in Other.
				</p>
			</div>
			{isPending && (
				<div className="space-y-2">
					<output className="sr-only">Loading your sessions</output>
					<Skeleton className="h-9 w-full" />
					<Skeleton className="h-9 w-full" />
				</div>
			)}
			{isError && !data && (
				<div role="alert" className="flex items-center gap-3 text-sm">
					<span className="text-warning">Your sessions did not load.</span>
					<Button variant="outline" size="sm" onClick={() => refetch()}>
						Try again
					</Button>
				</div>
			)}
			{data && <SessionsForm saved={data.sessions} />}
		</SettingsSection>
	);
}

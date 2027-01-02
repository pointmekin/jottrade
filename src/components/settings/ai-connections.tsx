import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { SectionHeading } from "@/components/section-heading";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
	useAiConnections,
	useEndAiConnection,
} from "@/hooks/use-ai-connections";
import { useServerSetup } from "@/hooks/use-server-setup";
import { copyText } from "@/lib/copy-text";
import { formatEntryDate } from "@/lib/journal-format";
import { deviceClock } from "@/lib/trading-day";
import type { getAiConnections } from "@/server/aiConnectionActions";

type Connection = NonNullable<
	Awaited<ReturnType<typeof getAiConnections>>
>["connections"][number];

function Address({ address }: { address: string }) {
	const handleCopy = () =>
		copyText(address).then(
			() => toast.success("The address is copied."),
			() => toast.error("The address was not copied. Select it and copy it."),
		);
	return (
		<div className="flex flex-wrap items-center gap-2">
			<code className="rounded-md bg-secondary px-3 py-2 text-sm break-all">
				{address}
			</code>
			<Button variant="outline" onClick={handleCopy}>
				Copy address
			</Button>
		</div>
	);
}

const lastUse = ({ lastUsedAt }: Connection) =>
	lastUsedAt
		? `Last used ${formatEntryDate(lastUsedAt, deviceClock().timeZone)}`
		: "Not used yet";

function readsText({ accounts, readsNotes }: Connection) {
	if (accounts.length === 0)
		return "Reads no account, because its accounts are deleted";
	return `Reads ${accounts.join(", ")}${readsNotes ? ", with your notes" : ""}`;
}

function ConnectionRow({ connection }: { connection: Connection }) {
	const end = useEndAiConnection();
	const { id, name, site } = connection;
	const handleEnd = () =>
		end.mutate(id, {
			onSuccess: () =>
				toast.success(`${name} can no longer read your journal.`),
			onError: (error) => toast.error(error.message),
		});
	return (
		<li className="flex flex-wrap items-center gap-x-2 gap-y-1 py-2">
			<div className="min-w-0 flex-1 text-sm">
				<p className="break-words">
					{name} <span className="text-muted-foreground">from {site}</span>
				</p>
				<p className="break-words text-muted-foreground">
					{readsText(connection)}
				</p>
				<p className="text-muted-foreground">{lastUse(connection)}</p>
			</div>
			<Button
				variant="destructive-outline"
				aria-label={`End the connection of ${name}`}
				disabled={end.isPending}
				onClick={handleEnd}
			>
				End
			</Button>
		</li>
	);
}

/** The AI tools that can read the journal. A server without AI connections shows nothing. */
export function AiConnections() {
	const setup = useServerSetup();
	return setup?.aiConnections && <Section />;
}

function Section() {
	const { data, isError, isPending, refetch } = useAiConnections();
	return (
		<section aria-label="AI tools" className="space-y-3 rounded-lg bg-card p-4">
			<SectionHeading title="AI tools" />
			<p className="max-w-prose text-sm text-muted-foreground">
				Ask an AI tool about your journal. Add this address to the tool as an
				MCP server. The tool opens JotTrade, and you choose which accounts it
				can read. It cannot change a trade.{" "}
				<Link
					to="/ai-tools"
					className="touch-area text-foreground underline underline-offset-4"
				>
					How to connect, and what you can ask
				</Link>
			</p>
			{data && <Address address={data.address} />}
			{isPending && (
				<div>
					<output className="sr-only">Loading the AI tools</output>
					<Skeleton className="h-9 w-full" />
				</div>
			)}
			{isError && (
				<div role="alert" className="flex items-center gap-3 text-sm">
					<span className="text-warning">Your AI tools did not load.</span>
					<Button variant="outline" size="sm" onClick={() => refetch()}>
						Try again
					</Button>
				</div>
			)}
			{data?.connections.length === 0 && (
				<p className="text-sm">No AI tool can read your journal.</p>
			)}
			{data && data.connections.length > 0 && (
				<ul className="divide-y divide-border">
					{data.connections.map((connection) => (
						<ConnectionRow key={connection.id} connection={connection} />
					))}
				</ul>
			)}
		</section>
	);
}

import { Loader2 } from "lucide-react";
import { type FormEvent, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
	useAllowAiConnection,
	useRefuseAiConnection,
} from "@/hooks/use-ai-connections";
import { type ConnectRequest, returnPlace } from "@/lib/ai-connection";
import { deviceClock } from "@/lib/trading-day";

const SENT = [
	"The results, balances and limits of these accounts, with their amounts. “Hide amounts” does not hide them here.",
	"Each trade in these accounts, with its plan, prices, times, fills and rule check.",
	"The names of the accounts, strategies and symbols, and your tags and mistakes.",
];

function AccountChoice({
	accounts,
	chosen,
	onChange,
}: {
	accounts: ConnectRequest["accounts"];
	chosen: number[];
	onChange: (chosen: number[]) => void;
}) {
	const id = useId();
	const chosenIds = new Set(chosen);
	return (
		<fieldset>
			<legend className="text-sm text-muted-foreground">
				Which accounts can it read?
			</legend>
			<ul className="mt-1">
				{accounts.map((account) => (
					<li key={account.id} className="flex items-center gap-2.5">
						<Checkbox
							id={`${id}-${account.id}`}
							checked={chosenIds.has(account.id)}
							onCheckedChange={(isChosen) =>
								onChange(
									isChosen
										? [...chosen, account.id]
										: chosen.filter((other) => other !== account.id),
								)
							}
						/>
						<label
							htmlFor={`${id}-${account.id}`}
							className="flex min-h-10 min-w-0 flex-1 items-center justify-between gap-3"
						>
							<span className="min-w-0 break-words">{account.name}</span>
							<span className="text-sm text-muted-foreground">
								{account.currency}
							</span>
						</label>
					</li>
				))}
			</ul>
		</fieldset>
	);
}

function NotesChoice({
	isOn,
	onChange,
}: {
	isOn: boolean;
	onChange: (isOn: boolean) => void;
}) {
	const id = useId();
	return (
		<div className="flex items-center gap-2.5">
			<Checkbox
				id={id}
				checked={isOn}
				onCheckedChange={(checked) => onChange(checked === true)}
			/>
			<label htmlFor={id} className="flex min-h-10 flex-1 items-center">
				Also let it read the notes of my trades
			</label>
		</div>
	);
}

export function ConnectForm({
	request,
	tool,
	onAnswer,
}: {
	request: string;
	tool: ConnectRequest;
	onAnswer: (answer: { title: string; text: string }) => void;
}) {
	const { accounts, name, site, returnsTo } = tool;
	const [chosen, setChosen] = useState(
		accounts.length === 1 ? [accounts[0].id] : [],
	);
	const [readsNotes, setReadsNotes] = useState(false);
	const allow = useAllowAiConnection();
	const refuse = useRefuseAiConnection();
	const isBusy = allow.isPending || refuse.isPending;
	const error = allow.error ?? refuse.error;

	// An address of an app does not replace this page, so the page must also show the answer.
	const goBack = (url: string, title: string) => {
		onAnswer({ title, text: `Go back to ${name}.` });
		// "Back" must not offer the same request a second time.
		window.location.replace(url);
	};
	const handleAllow = (event: FormEvent) => {
		event.preventDefault();
		refuse.reset();
		allow.mutate(
			{
				request,
				accountIds: chosen,
				timeZone: deviceClock().timeZone,
				readsNotes,
			},
			{ onSuccess: ({ url }) => goBack(url, `${name} is connected`) },
		);
	};
	const handleRefuse = () => {
		allow.reset();
		refuse.mutate(request, {
			onSuccess: ({ url }) => goBack(url, `${name} is not connected`),
		});
	};

	return (
		<form onSubmit={handleAllow} className="space-y-6">
			<p className="text-sm text-muted-foreground">
				The tool gave its own name. It comes from{" "}
				<span className="wrap-anywhere text-foreground">{site}</span>, and your
				answer goes to{" "}
				<span className="wrap-anywhere text-foreground">
					{returnPlace(returnsTo)}
				</span>
				. Cancel if you did not start this.
			</p>
			<AccountChoice accounts={accounts} chosen={chosen} onChange={setChosen} />
			<NotesChoice isOn={readsNotes} onChange={setReadsNotes} />
			<section aria-label="What it gets" className="text-sm">
				<h2 className="text-muted-foreground">
					What leaves JotTrade when you ask it a question
				</h2>
				<ul className="mt-1.5 list-disc space-y-1 pl-4">
					{SENT.map((line) => (
						<li key={line}>{line}</li>
					))}
					{readsNotes && <li>The notes of your trades.</li>}
				</ul>
				<p className="mt-3">
					{readsNotes
						? "Your screenshots and broker keys stay in JotTrade."
						: "Your notes, screenshots and broker keys stay in JotTrade."}{" "}
					The tool cannot change a trade or place an order. You can end this at
					any time in Settings, Your data.
				</p>
			</section>
			{error && (
				<p role="alert" className="text-sm text-warning">
					{error.message}
				</p>
			)}
			<div className="space-y-2">
				<Button
					type="submit"
					size="lg"
					className="w-full"
					disabled={isBusy || chosen.length === 0}
					aria-busy={allow.isPending}
				>
					{allow.isPending && <Loader2 className="animate-spin" />}
					{chosen.length === 0 ? "Choose an account" : "Allow reading"}
				</Button>
				<Button
					type="button"
					variant="ghost"
					size="lg"
					className="w-full"
					disabled={isBusy}
					onClick={handleRefuse}
				>
					Cancel
				</Button>
			</div>
		</form>
	);
}

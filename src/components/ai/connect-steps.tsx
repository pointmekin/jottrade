import { ArrowUpRight } from "lucide-react";
import { type ReactNode, useId } from "react";
import { SELF_HOSTING_URL } from "@/components/landing/links";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useServerSetup } from "@/hooks/use-server-setup";
import { CodeBlock, Prompt } from "./copy-block";
import { PROVIDERS } from "./providers";

const LINK = "underline underline-offset-4";
const NO_ADDRESS = "https://your-jottrade-address/mcp";

/** The build does not know the server. In the browser, this page is on the server that the tool connects to. */
function useAddress() {
	const isOn = useServerSetup()?.aiConnections === true;
	return isOn ? `${window.location.origin}/mcp` : NO_ADDRESS;
}

/** Says something only when the steps do not work here, or when nothing can find that out. */
function ServerNotice() {
	const isOff = useServerSetup()?.aiConnections === false;
	return (
		<>
			{isOff && (
				<p className="mb-8 rounded-xl bg-warning-wash px-5 py-4 text-lg/6">
					AI connections are turned off on this server, so these steps will not
					work here yet. If you run it, you can{" "}
					<a className={LINK} href={`${SELF_HOSTING_URL}#ai-tools`}>
						turn them on
					</a>
					.
				</p>
			)}
			<noscript>
				<p className="mb-8 text-lg/6">
					AI connections can be turned off on a server.{" "}
					<a className={LINK} href="/llms.txt">
						Check this server
					</a>
					.
				</p>
			</noscript>
		</>
	);
}

const StepRow = ({
	index,
	does,
	children,
}: {
	index: number;
	does: string;
	children?: ReactNode;
}) => (
	<li className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-y-3">
		<span aria-hidden className="text-lg/6 text-muted-foreground tabular-nums">
			{index}
		</span>
		<p className="text-lg/6 font-medium">{does}</p>
		{children && <div className="col-start-2">{children}</div>}
	</li>
);

function ProviderSteps({
	provider: { steps, isInCloud },
	address,
}: {
	provider: (typeof PROVIDERS)[number];
	address: string;
}) {
	const all = steps(address);
	return (
		<ol className="space-y-8">
			{all.map(({ does, opens, copies }, index) => (
				<StepRow key={does} index={index + 1} does={does}>
					{opens && (
						<Button asChild variant="outline" size="lg">
							<a href={opens.url} target="_blank" rel="noreferrer">
								{opens.name}
								<ArrowUpRight strokeWidth={1.5} />
							</a>
						</Button>
					)}
					{copies && <CodeBlock text={copies} name={does} />}
				</StepRow>
			))}
			<StepRow index={all.length + 1} does="Ask your first question">
				<Prompt text="How did my trades go this week?" />
			</StepRow>
			{isInCloud && (
				<li className="list-none pl-7 text-base text-muted-foreground">
					Some plans and workspaces block custom connections. If you host
					JotTrade yourself, your server has to be reachable from the internet.
				</li>
			)}
		</ol>
	);
}

const TRIGGER =
	"h-11 flex-none rounded-lg bg-field px-4 text-base text-foreground hover:bg-pressed data-[state=active]:bg-foreground data-[state=active]:text-background";

export function ConnectSteps() {
	const address = useAddress();
	const labelId = useId();
	return (
		<>
			<ServerNotice />
			<Tabs defaultValue={PROVIDERS[0].id} className="gap-0">
				<p id={labelId} className="text-[1.1875rem] leading-6 font-medium">
					Which AI tool do you use?
				</p>
				<TabsList
					aria-labelledby={labelId}
					className="mt-3 w-full flex-wrap justify-start gap-2 group-data-[orientation=horizontal]/tabs:h-auto pointer-coarse:group-data-[orientation=horizontal]/tabs:h-auto"
				>
					{PROVIDERS.map(({ id, name }) => (
						<TabsTrigger key={id} value={id} className={TRIGGER}>
							{name}
						</TabsTrigger>
					))}
				</TabsList>
				{PROVIDERS.map((provider) => (
					<TabsContent
						key={provider.id}
						value={provider.id}
						className="mt-6 rounded-xl bg-card px-5 py-7 focus-visible:ring-2 focus-visible:ring-ring md:px-8 md:py-9"
					>
						<ProviderSteps provider={provider} address={address} />
					</TabsContent>
				))}
			</Tabs>
			{address === NO_ADDRESS && (
				<p className="mt-4 text-base text-muted-foreground">
					Your address is in JotTrade under Settings, Your data, AI tools.
				</p>
			)}
		</>
	);
}

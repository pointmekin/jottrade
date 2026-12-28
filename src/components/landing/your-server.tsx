import { Button } from "@/components/ui/button";
import { ScrollPart, useScrollProgress } from "@/hooks/use-scroll-progress";
import { cn } from "@/lib/utils";
import { Place, REPOSITORY_URL, SELF_HOSTING_URL } from "./links";
import { PenStroke } from "./pen";
import { BigTitle, Lead, WIDTH } from "./scene";
import { during } from "./values";

const STEPS = [
	{
		does: "Get the code",
		types:
			"git clone https://github.com/pointmekin/jottrade.git && cd jottrade",
	},
	{ does: "Build it", types: "docker build -t jottrade:local ." },
	{
		does: "Fill in your settings",
		types: "cd self-host && cp example.env .env",
	},
	{ does: "Start it", types: "docker compose up --detach --wait" },
];

const OWNED = [
	"Take everything with you: a CSV of your trades, or one file with the whole journal.",
	"A saved broker key is encrypted. JotTrade asks for a read-only one.",
	"Delete your account, and your journal goes with it.",
];

export function YourServer() {
	const scene = useScrollProgress<HTMLElement>(ScrollPart.Enter);
	return (
		<section ref={scene} id={Place.YourServer} className="scene py-24 lg:py-36">
			<div className={WIDTH}>
				<BigTitle first="It is your journal." second="Keep it at home." />
				<div className="mt-14 grid gap-x-16 gap-y-12 lg:grid-cols-2">
					<div>
						<Lead>
							JotTrade is open source. Use it here, or run the same app on your
							own computer with Docker.
						</Lead>
						<ul className="mt-8 max-w-[34rem] space-y-4 text-lg/6">
							{OWNED.map((text) => (
								<li key={text}>{text}</li>
							))}
						</ul>
						<div className="mt-9 flex flex-wrap gap-2">
							<Button
								asChild
								variant="outline"
								size="lg"
								className="h-12 px-5 text-base"
							>
								<a href={SELF_HOSTING_URL}>Read the guide</a>
							</Button>
							<Button
								asChild
								variant="ghost"
								size="lg"
								className="h-12 px-5 text-base"
							>
								<a href={REPOSITORY_URL}>See the code</a>
							</Button>
						</div>
					</div>
					<ol className="rounded-xl bg-card px-5 py-2 md:px-7">
						{STEPS.map(({ does, types }, index) => (
							<li
								key={does}
								className={cn(
									"flex items-center gap-5 py-5",
									index > 0 && "border-t",
								)}
							>
								<PenStroke
									shape="tick"
									className="h-5 w-6 shrink-0"
									style={during(0.42 + index * 0.13, 0.52 + index * 0.13)}
								/>
								<span className="min-w-0">
									<span className="block text-lg font-medium">{does}</span>
									<code className="font-sans text-base [overflow-wrap:anywhere] text-muted-foreground">
										{types}
									</code>
								</span>
							</li>
						))}
					</ol>
				</div>
			</div>
		</section>
	);
}

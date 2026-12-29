import { Button } from "@/components/ui/button";
import { usePlayInView } from "@/hooks/use-play-in-view";
import { cn } from "@/lib/utils";
import { Place, SELF_HOSTING_URL } from "./links";
import { PenStroke } from "./pen";
import { RepositoryLink } from "./repository-link";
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
	"Export your trades as a CSV, or your whole journal as one file.",
	"Broker keys are encrypted, and JotTrade asks only for read-only keys.",
	"If you delete your account, your journal is deleted too.",
];

export function YourServer() {
	const scene = usePlayInView<HTMLOListElement>();
	return (
		<section id={Place.YourServer} className="py-24 lg:py-36">
			<div className={WIDTH}>
				<BigTitle first="Open source." second="Host it yourself." />
				<div className="mt-14 grid gap-x-16 gap-y-12 lg:grid-cols-2">
					<div>
						<Lead>
							Use JotTrade on this site, or run the same app on your own
							computer or server with Docker.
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
								<a href={SELF_HOSTING_URL}>Read the setup guide</a>
							</Button>
							<RepositoryLink />
						</div>
					</div>
					<ol
						ref={scene}
						className="scene rounded-xl bg-card px-5 py-2 md:px-7"
					>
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
									style={during(0.1 + index * 0.2, 0.25 + index * 0.2)}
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

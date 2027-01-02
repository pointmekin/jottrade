import { Link } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { BrandLink } from "@/components/brand-link";
import { LandingFooter } from "@/components/landing/last-word";
import { SKILLS_URL } from "@/components/landing/links";
import { PenStroke } from "@/components/landing/pen";
import { BigTitle, Lead, WIDTH } from "@/components/landing/scene";
import { StartLink } from "@/components/landing/start-link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AccessPicture } from "./access-picture";
import { AI_TOOLS } from "./ai-tool-list";
import { AskExamples } from "./ask-examples";
import { ConnectSteps } from "./connect-steps";
import { CodeBlock, Prompt } from "./copy-block";
import { FlowPicture } from "./flow-picture";

const LINK = "underline underline-offset-4";
const CONNECT = "connect";
const SECTION = cn(WIDTH, "py-20 lg:py-24");

const Header = () => (
	<header className="sticky top-0 z-40 bg-background">
		<div className={cn(WIDTH, "flex h-14 items-center justify-between gap-3")}>
			<BrandLink />
			<nav aria-label="Main" className="flex items-center gap-1">
				<Button asChild variant="ghost">
					<Link to="/sign-in">Sign in</Link>
				</Button>
				<StartLink isShort className="ml-1" />
			</nav>
		</div>
	</header>
);

const Hero = () => (
	<section className={cn(WIDTH, "pt-[clamp(2.5rem,7vh,5rem)] pb-20 lg:pb-24")}>
		<div className="grid gap-x-16 gap-y-9 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] lg:items-end">
			<h1 className="text-[clamp(2.5rem,6.6vw,5.75rem)] leading-[1] font-medium tracking-[-0.045em]">
				<span className="block">Chat with your</span>{" "}
				<span className="relative inline-block whitespace-nowrap">
					trading journal.
					<PenStroke
						isNow
						shape="underline"
						width={4}
						className="absolute inset-x-0 top-[108%] h-[0.2em] w-full"
					/>
				</span>
			</h1>
			<div className="max-lg:mt-3">
				<Lead>
					Connect JotTrade to Claude, ChatGPT or Codex and ask about your
					trades, your rules and your mistakes.
				</Lead>
				<Button asChild size="lg" className="mt-7 h-12 px-5 text-base">
					<a href={`#${CONNECT}`}>Connect your AI tool</a>
				</Button>
			</div>
		</div>
		<FlowPicture className="mt-16 lg:mt-24" />
	</section>
);

const Connect = () => (
	<section id={CONNECT} className={cn(SECTION, "scroll-mt-14")}>
		<BigTitle first="Connect" second="your AI tool." />
		<div className="mt-14 max-w-[52rem] md:ml-(--poster-step)">
			<ConnectSteps />
		</div>
	</section>
);

const MORE_QUESTIONS = [
	"How much can I still lose today?",
	"Show my losing gold trades from last month.",
	"Which rule do I break most often?",
	"Do I trade worse after a loss?",
];

const Fold = ({ title, children }: { title: string; children: ReactNode }) => (
	<details className="group py-1">
		<summary className="flex cursor-pointer list-none items-center justify-between gap-6 rounded-md py-4 text-[1.1875rem] leading-6 font-medium [&::-webkit-details-marker]:hidden">
			{title}
			<Plus
				aria-hidden
				strokeWidth={1.5}
				className="size-5 shrink-0 text-muted-foreground transition-transform duration-250 ease-smooth group-open:rotate-45"
			/>
		</summary>
		<div className="pb-5 text-lg/6 text-muted-foreground">{children}</div>
	</details>
);

const Ask = () => (
	<section className={SECTION}>
		<BigTitle first="Ask about" second="your own trades." />
		<div className="mt-14 lg:mt-20">
			<AskExamples />
		</div>
		<div className="mt-20 grid gap-x-20 gap-y-6 lg:grid-cols-2">
			<h3 className="text-2xl font-medium tracking-[-0.02em]">More to try</h3>
			<ul className="max-w-[34rem] space-y-2">
				{MORE_QUESTIONS.map((text) => (
					<li key={text}>
						<Prompt text={text} />
					</li>
				))}
			</ul>
		</div>
	</section>
);

const Access = () => (
	<section className={SECTION}>
		<BigTitle first="Choose what" second="it can read." />
		<div className="mt-14 grid items-start gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
			<Lead>
				When you sign in, JotTrade asks which accounts to share and whether to
				include your notes. Your AI tool sees real amounts, even if you hide
				them in the app.
			</Lead>
			<AccessPicture />
		</div>
	</section>
);

const SKILLS = [
	{
		name: "Weekly review",
		asks: "Do my weekly review.",
		gives:
			"Your week in numbers, the rules you broke, up to three trades to look at again, and a question to take into next week.",
	},
	{
		name: "Trade check",
		asks: "Check this trade before I place it.",
		gives:
			"Give it your entry, stop and size. It tells you which of your rules the trade breaks.",
	},
	{
		name: "Full audit",
		asks: "Do a full audit of this year.",
		gives:
			"Months of trading by strategy, symbol, session, habit and rule, with a list of what has too few trades to judge.",
	},
];

const Skills = () => (
	<section className={SECTION}>
		<BigTitle first="Weekly reviews" second="and trade checks." />
		<div className="mt-14 grid gap-x-16 gap-y-12 lg:grid-cols-2">
			<div className="space-y-6">
				<Lead>
					Skills are instructions your AI tool follows for one job. We wrote
					three for JotTrade. This command installs them in Claude Code, Codex,
					OpenCode and others.
				</Lead>
				<CodeBlock
					name="Install the skills"
					text={`npx skills add ${SKILLS_URL}`}
				/>
				<p className="text-base text-muted-foreground">
					You can also{" "}
					<a className={LINK} href={SKILLS_URL}>
						read them on GitHub
					</a>
					.
				</p>
			</div>
			<ul className="space-y-10">
				{SKILLS.map(({ name, asks, gives }) => (
					<li key={name} className="space-y-3">
						<h3 className="text-[1.1875rem] leading-6 font-medium">{name}</h3>
						<p className="max-w-[34rem] text-lg/6 text-pretty text-muted-foreground">
							{gives}
						</p>
						<Prompt text={asks} className="max-w-[34rem]" />
					</li>
				))}
			</ul>
		</div>
	</section>
);

const QUESTIONS = [
	{
		asks: "How do I disconnect?",
		answer:
			"In JotTrade, open Settings, Your data, AI tools and click End. The tool loses access right away, but keeps what it has already read. Resetting your password disconnects every tool, and so does leaving one unused for 30 days.",
	},
	{
		asks: "Who sees my data?",
		answer:
			"The AI tool you connect and the company that runs its model. Their privacy terms apply to what they receive. JotTrade sends data only when the tool asks for it.",
	},
	{
		asks: "Can I trust the numbers?",
		answer:
			"JotTrade calculates them the same way it does in the app. The AI writes the sentences around them and can still get something wrong, so open the trade in JotTrade when it matters.",
	},
	{
		asks: "Can I change which accounts it reads?",
		answer:
			"Yes. Disconnect the tool, connect it again and pick the accounts you want.",
	},
];

const Questions = () => (
	<section
		className={cn(
			SECTION,
			"grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]",
		)}
	>
		<h2 className="text-[clamp(2.25rem,4.4vw,3.75rem)] leading-[1.02] font-medium tracking-[-0.04em]">
			Questions
		</h2>
		<div className="divide-y">
			{QUESTIONS.map(({ asks, answer }) => (
				<Fold key={asks} title={asks}>
					<p className="max-w-[38rem]">{answer}</p>
				</Fold>
			))}
			<Fold title={`Which ${AI_TOOLS.length} tools does the MCP server have?`}>
				<dl className="space-y-4">
					{AI_TOOLS.map(({ name, gives }) => (
						<div key={name}>
							<dt className="text-foreground">{name}</dt>
							<dd>{gives}</dd>
						</div>
					))}
				</dl>
			</Fold>
		</div>
	</section>
);

export const AiToolsPage = () => (
	<div className="overflow-x-clip">
		<Header />
		<main>
			<Hero />
			<Connect />
			<Ask />
			<Access />
			<Skills />
			<Questions />
		</main>
		<LandingFooter />
	</div>
);

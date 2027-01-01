import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { BrandLink } from "@/components/brand-link";
import {
	REPOSITORY_URL,
	SELF_HOSTING_URL,
	SKILLS_URL,
} from "@/components/landing/links";
import { Button } from "@/components/ui/button";
import { useServerSetup } from "@/hooks/use-server-setup";
import { AI_TOOLS } from "./ai-tool-list";

const LINK = "underline underline-offset-4";

const OPENCODE_SETTING = `"mcp": {
  "jottrade": {
    "type": "remote",
    "url": "<the address from Settings>"
  }
}`;

/** The build does not know the server, so the first text is true for each one. */
function ServerState() {
	const hasConnections = useServerSetup()?.aiConnections;
	if (hasConnections === undefined)
		return (
			<>
				The owner of a server turns this on. If it is off, the server has no
				connection for AI tools.{" "}
				<a className={LINK} href="/llms.txt">
					See if this server has it
				</a>
				.
			</>
		);
	if (hasConnections)
		return "This server has a connection for AI tools. You decide if a tool can read your journal.";
	return (
		<>
			This server has no connection for AI tools, so the steps on this page do
			not work here. The owner of the server can{" "}
			<a className={LINK} href={`${SELF_HOSTING_URL}#ai-tools`}>
				turn it on
			</a>
			.
		</>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section className="mt-14 space-y-4 text-lg/6">
			<h2 className="text-3xl font-medium">{title}</h2>
			{children}
		</section>
	);
}

const Code = ({ children }: { children: string }) => (
	<pre className="overflow-x-auto rounded-md bg-secondary px-3 py-2 font-sans text-base">
		<code className="font-sans">{children}</code>
	</pre>
);

const Points = ({ children }: { children: ReactNode }) => (
	<ul className="list-disc space-y-2 pl-5">{children}</ul>
);

function Connect() {
	return (
		<Section title="Connect a tool">
			<ol className="list-decimal space-y-2 pl-5">
				<li>
					In JotTrade, open Settings, Your data, AI tools. Copy the address. It
					ends with /mcp.
				</li>
				<li>Add the address to your AI tool as an MCP server.</li>
				<li>
					The tool opens JotTrade in your browser. Sign in, choose the accounts,
					and select “Allow reading”.
				</li>
				<li>Ask a question.</li>
			</ol>
			<h3 className="pt-4 font-medium">OpenCode</h3>
			<p>Add this to opencode.json:</p>
			<Code>{OPENCODE_SETTING}</Code>
			<p>Then sign in from the terminal:</p>
			<Code>opencode mcp auth jottrade</Code>
			<h3 className="pt-4 font-medium">Other AI tools</h3>
			<p>
				We tested the whole connection only with OpenCode. Claude.ai, Claude
				Desktop and ChatGPT are not tested yet.
			</p>
		</Section>
	);
}

function Questions() {
	return (
		<Section title="What you can ask">
			<p className="text-muted-foreground">
				The AI tool selects the right part of JotTrade for your question. Under
				20 trades, an answer says “Few trades”. A fact that the journal does not
				have is “Not known”.
			</p>
			<dl className="divide-y">
				{AI_TOOLS.map(({ name, asks, gives }) => (
					<div key={name} className="py-4">
						<dt className="font-medium">{asks}</dt>
						<dd className="mt-1 text-muted-foreground">
							{gives} <span className="whitespace-nowrap">({name})</span>
						</dd>
					</div>
				))}
			</dl>
		</Section>
	);
}

function WhatLeaves() {
	return (
		<Section title="What leaves your journal">
			<Points>
				<li>
					Only the accounts that you chose. To change them, end the connection
					and connect again.
				</li>
				<li>
					Your amounts, also when “Hide amounts” is on, and the names of your
					accounts, strategies, sessions, symbols, tags and mistakes.
				</li>
				<li>
					Your notes stay in JotTrade, unless you select “Also let it read the
					notes of my trades”.
				</li>
				<li>Your screenshots and broker keys always stay in JotTrade.</li>
			</Points>
			<p>
				The answers go to the AI tool that you connected, and to the AI model
				that it uses. Their rules then apply to this data.
			</p>
		</Section>
	);
}

function Skills() {
	return (
		<Section title="Give the tool a method">
			<p>
				A skill is a text file that tells an AI tool how to do one task. We have
				three: a weekly review, a check before a trade, and a full audit of a
				long period. Copy a folder from{" "}
				<a className={LINK} href={SKILLS_URL}>
					skills on GitHub
				</a>{" "}
				to the skills folder of your tool. For OpenCode, this is
				~/.config/opencode/skills.
			</p>
		</Section>
	);
}

function End() {
	return (
		<Section title="End a connection">
			<p>
				In Settings, Your data, AI tools, select “End” next to the tool. Its
				next question to JotTrade fails. What the tool got before stays with the
				tool.
			</p>
			<p>
				A new password from “Forgot password?” also ends each connection. A tool
				that you do not use for 30 days must connect again.
			</p>
		</Section>
	);
}

export function AiToolsPage() {
	return (
		<div className="mx-auto w-full max-w-3xl px-4 pb-16 md:px-7">
			<header className="flex h-14 items-center justify-between gap-3">
				<BrandLink />
				<Button asChild variant="ghost">
					<Link to="/sign-in">Sign in</Link>
				</Button>
			</header>
			<main className="pt-16">
				<h1 className="text-[clamp(2.25rem,4.4vw,3.75rem)] leading-[1.02] font-medium tracking-[-0.04em] text-balance">
					Ask an AI tool about your trades
				</h1>
				<p className="mt-8 text-lg/6 text-muted-foreground sm:text-[1.125rem] sm:leading-7">
					An AI tool that you already use can read your journal and answer a
					question about it. JotTrade calculates each number. The tool only
					reads: it cannot change a trade or place an order.
				</p>
				<p className="mt-8 rounded-xl bg-card px-5 py-4 text-lg/6">
					<ServerState />
				</p>
				<Connect />
				<Questions />
				<WhatLeaves />
				<Skills />
				<End />
			</main>
			<footer className="mt-16 flex flex-wrap gap-x-6 gap-y-2 border-t py-7 text-base text-muted-foreground">
				<Link className={LINK} to="/">
					What JotTrade does
				</Link>
				<a className={LINK} href={SELF_HOSTING_URL}>
					Host it yourself
				</a>
				<a className={LINK} href={REPOSITORY_URL}>
					GitHub
				</a>
			</footer>
		</div>
	);
}

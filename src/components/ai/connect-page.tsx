import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { ConnectForm } from "@/components/ai/connect-form";
import { AuthPage } from "@/components/auth/auth-page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useConnectRequest } from "@/hooks/use-ai-connections";
import { authClient } from "@/lib/auth-client";

function ToSettings() {
	return (
		<Link to="/settings/data" className="text-foreground underline">
			Open Your data in Settings
		</Link>
	);
}

/** One question: can this AI tool read the journal, and which accounts? */
export function ConnectPage({ request }: { request: string | undefined }) {
	const { data: session } = authClient.useSession();
	const {
		data: tool,
		isPending,
		isError,
		refetch,
	} = useConnectRequest(request);
	const [answer, setAnswer] = useState<{ title: string; text: string }>();

	if (isPending)
		return (
			<AuthPage title="Connect an AI tool" footer={null}>
				<output className="sr-only">Loading the request</output>
				<div aria-hidden="true" className="space-y-4">
					<Skeleton className="h-10" />
					<Skeleton className="h-24" />
					<Skeleton className="h-10" />
				</div>
			</AuthPage>
		);
	if (isError)
		return (
			<AuthPage
				title="Connect an AI tool"
				error="The request did not load."
				footer={<ToSettings />}
			>
				<Button variant="outline" onClick={() => refetch()}>
					Try again
				</Button>
			</AuthPage>
		);
	if (answer)
		return (
			<AuthPage
				title={answer.title}
				description={answer.text}
				footer={<ToSettings />}
			/>
		);
	if (!tool || !request)
		return (
			<AuthPage
				title="This request is too old"
				description="Start the connection again in your AI tool. A request stays open for 10 minutes."
				footer={<ToSettings />}
			/>
		);
	return (
		<AuthPage
			title={`Let ${tool.name} read your journal?`}
			footer={session && `You are signed in as ${session.user.email}.`}
		>
			<ConnectForm request={request} tool={tool} onAnswer={setAnswer} />
		</AuthPage>
	);
}

import { createFileRoute, useLoaderData } from "@tanstack/react-router";
import { useId, useState } from "react";
import { AuthField, AuthLink, AuthSubmit } from "@/components/auth/auth-form";
import { AuthPage } from "@/components/auth/auth-page";
import { authClient } from "@/lib/auth-client";
import { pageTitle } from "@/lib/page-title";

export const Route = createFileRoute("/_unauthenticated/forgot-password")({
	head: pageTitle("Reset your password"),
	component: ForgotPassword,
});

const REQUEST_FAILED = "The request failed. Try again.";

function ForgotPassword() {
	const setup = useLoaderData({ from: "/_unauthenticated" });
	const emailId = useId();
	const [email, setEmail] = useState("");
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [sent, setSent] = useState(false);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setLoading(true);
		setError("");
		try {
			const { error } = await authClient.requestPasswordReset({
				email,
				redirectTo: "/reset-password",
			});
			if (error) setError(error.message ?? REQUEST_FAILED);
			else setSent(true);
		} catch {
			setError(REQUEST_FAILED);
		} finally {
			setLoading(false);
		}
	};

	const footer = <AuthLink to="/sign-in">Back to sign in</AuthLink>;
	if (setup?.email === false)
		return (
			<AuthPage
				title="Reset your password"
				description="This server cannot send email, so it cannot send a reset link. Ask the person who runs this server for help."
				footer={footer}
			/>
		);
	if (sent)
		return (
			<AuthPage
				title="Check your email"
				description="If an account exists for this email, we sent a reset link. It works for 1 hour."
				footer={footer}
			/>
		);
	return (
		<AuthPage
			title="Reset your password"
			description="We send a link to the email of your account."
			error={error}
			footer={footer}
		>
			<form onSubmit={handleSubmit} className="space-y-4">
				<AuthField
					id={emailId}
					label="Email"
					type="email"
					autoComplete="email"
					value={email}
					onChange={setEmail}
				/>
				<AuthSubmit
					isPending={loading}
					label="Send reset link"
					pendingLabel="Sending…"
				/>
			</form>
		</AuthPage>
	);
}

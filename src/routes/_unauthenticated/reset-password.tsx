import { createFileRoute, Link, useSearch } from "@tanstack/react-router";
import { useId, useState } from "react";
import { z } from "zod";
import { AuthField, AuthLink, AuthSubmit } from "@/components/auth/auth-form";
import { AuthPage } from "@/components/auth/auth-page";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { pageTitle } from "@/lib/page-title";
import { newPasswordError, PASSWORD_MIN_LENGTH } from "@/lib/password";

// Better Auth redirects from the email link with `token`, or with
// `error=INVALID_TOKEN` when the token expired or was used.
const resetSearchSchema = z.object({
	token: z.string().optional().catch(undefined),
	error: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/_unauthenticated/reset-password")({
	validateSearch: resetSearchSchema,
	head: pageTitle("Set a new password"),
	component: ResetPassword,
});

const REQUEST_FAILED = "The request failed. Try again.";

function ResetPassword() {
	const search = useSearch({ from: "/_unauthenticated/reset-password" });
	const passwordId = useId();
	const confirmId = useId();
	const [password, setPassword] = useState("");
	const [confirm, setConfirm] = useState("");
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");
	const [isInvalidLink, setIsInvalidLink] = useState(
		!search.token || Boolean(search.error),
	);
	const [isDone, setIsDone] = useState(false);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		const invalid = newPasswordError(password, confirm);
		if (invalid) {
			setError(invalid);
			return;
		}
		setLoading(true);
		setError("");
		try {
			const { error } = await authClient.resetPassword({
				newPassword: password,
				token: search.token,
			});
			if (error?.code === "INVALID_TOKEN") setIsInvalidLink(true);
			else if (error) setError(error.message ?? REQUEST_FAILED);
			else setIsDone(true);
		} catch {
			setError(REQUEST_FAILED);
		} finally {
			setLoading(false);
		}
	};

	if (isInvalidLink)
		return (
			<AuthPage
				title="This link does not work"
				description="It expired or was already used."
				footer={<AuthLink to="/sign-in">Back to sign in</AuthLink>}
			>
				<Button asChild size="lg" className="w-full">
					<Link to="/forgot-password">Request a new link</Link>
				</Button>
			</AuthPage>
		);

	if (isDone)
		return (
			<AuthPage
				title="Your password changed"
				description="Other devices are signed out."
				footer={null}
			>
				<Button asChild size="lg" className="w-full">
					<Link to="/sign-in">Sign in</Link>
				</Button>
			</AuthPage>
		);

	return (
		<AuthPage
			title="Set a new password"
			error={error}
			footer={<AuthLink to="/sign-in">Back to sign in</AuthLink>}
		>
			<form onSubmit={handleSubmit} className="space-y-4">
				<AuthField
					id={passwordId}
					label="New password"
					type="password"
					autoComplete="new-password"
					value={password}
					onChange={setPassword}
					hint={`Use at least ${PASSWORD_MIN_LENGTH} characters.`}
				/>
				<AuthField
					id={confirmId}
					label="Confirm new password"
					type="password"
					autoComplete="new-password"
					value={confirm}
					onChange={setConfirm}
				/>
				<AuthSubmit
					isPending={loading}
					label="Reset password"
					pendingLabel="Saving…"
				/>
			</form>
		</AuthPage>
	);
}

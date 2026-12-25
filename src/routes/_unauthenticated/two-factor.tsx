import {
	createFileRoute,
	Link,
	useRouter,
	useSearch,
} from "@tanstack/react-router";
import { useId, useState } from "react";
import { AuthField, AuthSubmit } from "@/components/auth/auth-form";
import { AuthPage } from "@/components/auth/auth-page";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { pageTitle } from "@/lib/page-title";
import {
	noteSignOut,
	returnSearchSchema,
	SIGNED_IN_HOME,
} from "@/lib/return-path";

export const Route = createFileRoute("/_unauthenticated/two-factor")({
	validateSearch: returnSearchSchema,
	head: pageTitle("Two-factor authentication"),
	component: TwoFactorChallenge,
});

const REQUEST_FAILED = "The request failed. Try again.";
const CHALLENGE_EXPIRED = "This sign-in expired. Go back and sign in again.";
const EXPIRED_CODES = new Set([
	"INVALID_TWO_FACTOR_COOKIE",
	"TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE",
]);

function TwoFactorChallenge() {
	const router = useRouter();
	const { next } = useSearch({ from: "/_unauthenticated/two-factor" });
	const codeId = useId();
	const [code, setCode] = useState("");
	const [useRecoveryCode, setUseRecoveryCode] = useState(false);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState("");

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		setLoading(true);
		setError("");
		try {
			const body = { code: code.trim() };
			const { error } = useRecoveryCode
				? await authClient.twoFactor.verifyBackupCode(body)
				: await authClient.twoFactor.verifyTotp(body);
			if (!error) {
				noteSignOut(false);
				await router.navigate({ href: next ?? SIGNED_IN_HOME });
				return;
			}
			if (error.code && EXPIRED_CODES.has(error.code)) {
				setError(CHALLENGE_EXPIRED);
			} else {
				setError(error.message ?? REQUEST_FAILED);
			}
		} catch {
			setError(REQUEST_FAILED);
		}
		setLoading(false);
	};

	const switchMethod = () => {
		setUseRecoveryCode((value) => !value);
		setCode("");
		setError("");
	};

	return (
		<AuthPage
			title="Two-factor authentication"
			description={
				useRecoveryCode
					? "Enter one of your recovery codes. Each code works one time."
					: "Enter the 6-digit code from your authenticator app."
			}
			error={error}
			footer={
				<Link
					to="/sign-in"
					search={{ next }}
					className="text-foreground underline"
				>
					Back to sign in
				</Link>
			}
		>
			<form onSubmit={handleSubmit} className="space-y-4">
				<AuthField
					id={codeId}
					label={useRecoveryCode ? "Recovery code" : "Authentication code"}
					type="text"
					autoComplete="one-time-code"
					value={code}
					onChange={setCode}
				/>
				<AuthSubmit
					isPending={loading}
					label="Verify"
					pendingLabel="Verifying…"
				/>
			</form>
			<Button
				type="button"
				variant="ghost"
				size="lg"
				onClick={switchMethod}
				className="mt-2 w-full"
			>
				{useRecoveryCode ? "Use your authenticator app" : "Use a recovery code"}
			</Button>
		</AuthPage>
	);
}

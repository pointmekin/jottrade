import { useServerSetup } from "@/hooks/use-server-setup";

/** How a user who signs in with Google gets a password. */
export function AddPasswordHint() {
	if (useServerSetup()?.email === false)
		return "To add a password, this server must send you an email, and it cannot send email.";
	return 'To add a password, sign out and use "Forgot password?" on the sign-in page.';
}

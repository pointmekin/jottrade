/** The values that each optional service needs. */
const SERVICES = {
	google: {
		label: "Google sign-in",
		names: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
	},
	gemini: { label: "Gemini", names: ["GEMINI_API_KEY"] },
	screenshots: {
		label: "Screenshot storage",
		names: ["GCP_BUCKET_NAME", "GCP_SERVICE_ACCOUNT_KEY"],
	},
	email: { label: "Email", names: ["RESEND_API_KEY", "EMAIL_FROM"] },
};

function isSetUp({ label, names }: { label: string; names: string[] }) {
	const missing = names.filter((name) => !process.env[name]);
	if (missing.length > 0 && missing.length < names.length) {
		console.warn(`${label} is off: ${missing.join(", ")} is not set.`);
	}
	return missing.length === 0;
}

export function readServerSetup() {
	const hasEmailValues = isSetUp(SERVICES.email);
	return {
		google: isSetUp(SERVICES.google),
		gemini: isSetUp(SERVICES.gemini),
		screenshots: isSetUp(SERVICES.screenshots),
		// Outside production, the server log takes the place of the email.
		email: hasEmailValues || process.env.NODE_ENV !== "production",
	};
}

/**
 * What this server can do. The process reads it when it starts, not the build.
 * `getServerSetup` gives it to every visitor, so it holds no value of a variable.
 */
export const serverSetup = readServerSetup();

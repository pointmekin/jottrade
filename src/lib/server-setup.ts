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

/** Who can make an account, from SIGN_UP_MODE. */
export const SignUpMode = {
	Open: "open",
	First: "first",
	Closed: "closed",
} as const;

export type SignUpMode = (typeof SignUpMode)[keyof typeof SignUpMode];

export function readSignUpMode(value = process.env.SIGN_UP_MODE): SignUpMode {
	if (!value) return SignUpMode.Open;
	const modes: string[] = Object.values(SignUpMode);
	if (!modes.includes(value)) {
		throw new Error(
			`SIGN_UP_MODE must be one of ${modes.join(", ")}; got "${value}".`,
		);
	}
	return value as SignUpMode;
}

/** `isSignUpOpen` (src/db/sign-up.ts) gives the answer for this moment. */
export const signUpMode = readSignUpMode();

const Switch = { On: "on", Off: "off" } as const;

const isThisComputer = (hostname: string) =>
	["localhost", "127.0.0.1", "[::1]"].includes(hostname);

/** The sign-in of an AI tool sends tokens, so its standard refuses plain HTTP except on the same computer. */
function hasSafeAddress(address = "") {
	if (!URL.canParse(address)) return false;
	const { protocol, hostname } = new URL(address);
	return protocol === "https:" || isThisComputer(hostname);
}

/** If AI tools can connect to the journal, from AI_CONNECTIONS. */
export function readAiConnections(value = process.env.AI_CONNECTIONS) {
	const values: string[] = Object.values(Switch);
	if (value && !values.includes(value)) {
		throw new Error(
			`AI_CONNECTIONS must be one of ${values.join(", ")}; got "${value}".`,
		);
	}
	if (value === Switch.Off) return false;
	if (hasSafeAddress(process.env.BETTER_AUTH_URL)) return true;
	if (value === Switch.On) {
		console.warn(
			"AI connections are off: BETTER_AUTH_URL must start with https://, or be an address of this computer.",
		);
	}
	return false;
}

export function readServerSetup() {
	const hasEmailValues = isSetUp(SERVICES.email);
	return {
		google: isSetUp(SERVICES.google),
		gemini: isSetUp(SERVICES.gemini),
		screenshots: isSetUp(SERVICES.screenshots),
		// Outside production, the server log takes the place of the email.
		email: hasEmailValues || process.env.NODE_ENV !== "production",
		aiConnections: readAiConnections(),
	};
}

/**
 * What this server can do. The process reads it when it starts, not the build.
 * `getServerSetup` gives it to every visitor, so it holds no value of a variable.
 */
export const serverSetup = readServerSetup();

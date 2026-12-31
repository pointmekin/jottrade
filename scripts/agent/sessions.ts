import { existsSync, readFileSync } from "node:fs";
import { request } from "@playwright/test";
import { SEED_PASSWORD, SeedUser } from "../../e2e/support";
import { type Instance, sessionFile } from "./instance";

const SEED_USERS = Object.entries(SeedUser).map(([name, email], index) => ({
	name: name.toLowerCase(),
	email,
	// Better Auth limits sign-in per client address in production.
	address: `10.200.0.${index + 1}`,
}));

export async function hasSession(instance: Instance, user: string) {
	const file = sessionFile(instance, user);
	if (!existsSync(file)) return false;
	const { cookies } = JSON.parse(readFileSync(file, "utf8")) as {
		cookies: { name: string; value: string }[];
	};
	const response = await fetch(`${instance.url}/api/auth/get-session`, {
		headers: {
			cookie: cookies.map(({ name, value }) => `${name}=${value}`).join("; "),
		},
	});
	return response.ok && (await response.json()) !== null;
}

/** Signs in through the real endpoint and saves the session for the browser. */
export async function saveSession(
	instance: Instance,
	{ name, email, address }: { name: string; email: string; address: string },
	signUp = false,
) {
	const context = await request.newContext({
		baseURL: instance.url,
		extraHTTPHeaders: { "x-forwarded-for": address },
	});
	try {
		const response = await context.post(
			`/api/auth/${signUp ? "sign-up" : "sign-in"}/email`,
			{ data: { name, email, password: SEED_PASSWORD } },
		);
		if (!response.ok())
			throw new Error(
				`No session for ${email}: ${response.status()} ${await response.text()}`,
			);
		await context.storageState({ path: sessionFile(instance, name) });
	} finally {
		await context.dispose();
	}
}

export async function signInAll(instance: Instance) {
	await Promise.all(
		SEED_USERS.map(async (user) => {
			if (!(await hasSession(instance, user.name)))
				await saveSession(instance, user);
		}),
	);
}

export async function sessionProblems(instance: Instance) {
	const states = await Promise.all(
		SEED_USERS.map(async ({ name }) => ({
			name,
			ok: await hasSession(instance, name),
		})),
	);
	return states.filter(({ ok }) => !ok).map(({ name }) => `no ${name}`);
}

export const seedUserNames = SEED_USERS.map(({ name }) => name);

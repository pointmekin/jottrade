import { db } from "@/db";
import { user, verification } from "@/db/schema";
import { SignUpMode, signUpMode } from "@/lib/server-setup";

/** The first person always gets this id. */
export const FIRST_USER_ID = "first-person";

export async function isSignUpOpen() {
	if (signUpMode !== SignUpMode.First) return signUpMode === SignUpMode.Open;
	const users = await db.select({ id: user.id }).from(user).limit(1);
	return users.length === 0;
}

/**
 * The fields to add to a new user. Two people can both find an empty server. They
 * get the same id, so the primary key refuses the second one.
 */
export async function newUserFields() {
	if (signUpMode !== SignUpMode.First) return {};
	// The id can come back after a deletion. A reset link of the deleted person must not fit the new one.
	await db.delete(verification);
	return { id: FIRST_USER_ID };
}

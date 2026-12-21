import {
	createCipheriv,
	createDecipheriv,
	hkdfSync,
	randomBytes,
} from "node:crypto";

export type BrokerKey = { apiKey: string; privateKey: string };

const VERSION = "v1";
const IV_BYTES = 12;
const TAG_BYTES = 16;

function encryptionKey() {
	const secret = process.env.BETTER_AUTH_SECRET;
	if (!secret)
		throw new Error(
			"Set BETTER_AUTH_SECRET before you connect a broker. It encrypts the API key.",
		);
	return Buffer.from(
		hkdfSync("sha256", secret, "", "jottrade:broker-credentials:v1", 32),
	);
}

/** The scope binds a stored key to its user and account, so a copied row does not decrypt elsewhere. */
export const credentialScope = (userId: string, externalAccountId: string) =>
	`${userId}:${externalAccountId}`;

export function encryptBrokerKey(key: BrokerKey, scope: string): string {
	const iv = randomBytes(IV_BYTES);
	const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
	cipher.setAAD(Buffer.from(scope));
	const body = Buffer.concat([
		cipher.update(JSON.stringify(key), "utf8"),
		cipher.final(),
	]);
	const sealed = Buffer.concat([iv, cipher.getAuthTag(), body]);
	return `${VERSION}.${sealed.toString("base64")}`;
}

/** Null when the key cannot be read, for example after BETTER_AUTH_SECRET changed. */
export function decryptBrokerKey(
	stored: string,
	scope: string,
): BrokerKey | null {
	const [version, data] = stored.split(".");
	if (version !== VERSION || !data) return null;
	const sealed = Buffer.from(data, "base64");
	const key = encryptionKey();
	try {
		const decipher = createDecipheriv(
			"aes-256-gcm",
			key,
			sealed.subarray(0, IV_BYTES),
			{ authTagLength: TAG_BYTES },
		);
		decipher.setAAD(Buffer.from(scope));
		decipher.setAuthTag(sealed.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
		const text = Buffer.concat([
			decipher.update(sealed.subarray(IV_BYTES + TAG_BYTES)),
			decipher.final(),
		]).toString("utf8");
		return JSON.parse(text) as BrokerKey;
	} catch {
		return null;
	}
}

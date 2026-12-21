import {
	createHash,
	createPrivateKey,
	type KeyObject,
	sign,
} from "node:crypto";

// PKCS#8 header of an Ed25519 key. The 32-byte seed follows it.
const PKCS8_ED25519 = Buffer.from("302e020100300506032b657004220420", "hex");
const EMPTY_BODY_HASH = createHash("sha256").digest("base64url");

/** Exness shows a private key as 128 hex characters: the seed, then the public key. */
export function readPrivateKey(value: string): KeyObject {
	const text = value.trim();
	const der = text.startsWith("-----BEGIN")
		? Buffer.from(text.replaceAll(/-----[A-Z ]+-----|\s/g, ""), "base64")
		: Buffer.concat([PKCS8_ED25519, Buffer.from(text.slice(0, 64), "hex")]);
	const key = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
	if (key.asymmetricKeyType !== "ed25519")
		throw new Error("The private key is not an Ed25519 key.");
	return key;
}

/** Signs a GET. There is no function for another method, so this app cannot trade. */
export function signedGetHeaders(
	apiKey: string,
	privateKey: KeyObject,
	path: string,
	now = Date.now(),
): Record<string, string> {
	const payload = Buffer.from(
		JSON.stringify({
			api_key: apiKey,
			idempotency_key: "",
			timestamp: now,
			sign_version: 1,
			method: "GET",
			path,
			body_hash: EMPTY_BODY_HASH,
		}),
	);
	return {
		"User-Agent": "JotTrade/1.0",
		"EXN-API-KEY": apiKey,
		"EXN-IDEMPOTENCY-KEY": "",
		"EXN-TIMESTAMP": String(now),
		"EXN-SIGN-VERSION": "1",
		"EXN-DATA": payload.toString("base64url"),
		"EXN-SIGN": sign(null, payload, privateKey).toString("base64url"),
	};
}

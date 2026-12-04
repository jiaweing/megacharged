import { X509Certificate } from "node:crypto";

import { readU32le, readU64le } from "./byte-reader";
import type { ZipFile } from "./zip";

const MAGIC = "APK Sig Block 42";
const SCHEME_IDS: Record<number, string> = {
	462663009: "v3.1",
	1896449818: "v2",
	4031998144: "v3",
};

export interface SignerCertificate {
	scheme: string;
	sha256: string;
	subject: string;
}

/** Length-prefixed (u32 LE) items laid end to end inside `bytes`. */
function* lengthPrefixed(bytes: Uint8Array): Generator<Uint8Array> {
	let p = 0;
	while (p + 4 <= bytes.length) {
		const length = readU32le(bytes, p);
		p += 4;
		yield bytes.subarray(p, p + length);
		p += length;
	}
}

const firstItem = (bytes: Uint8Array): Uint8Array => {
	for (const item of lengthPrefixed(bytes)) {
		return item;
	}
	return new Uint8Array();
};

function certificatesOfScheme(
	value: Uint8Array,
	scheme: string
): SignerCertificate[] {
	const found: SignerCertificate[] = [];
	for (const signer of lengthPrefixed(firstItem(value))) {
		const signedData = firstItem(signer);
		const parts = [...lengthPrefixed(signedData)];
		const certificates = parts[1] ?? new Uint8Array();
		for (const der of lengthPrefixed(certificates)) {
			const certificate = new X509Certificate(Buffer.from(der));
			found.push({
				scheme,
				sha256: certificate.fingerprint256,
				subject: certificate.subject.replaceAll("\n", ", "),
			});
		}
	}
	return found;
}

/**
 * Reads the signer certificates from the APK Signing Block (schemes v2 and v3).
 * Returns an empty list when the APK has no signing block.
 */
export function readSigningCertificates(apk: ZipFile): SignerCertificate[] {
	const directory = apk.centralDirectoryOffset;
	if (directory < 32) {
		return [];
	}
	const footer = apk.readRange(directory - 24, 24);
	if (new TextDecoder().decode(footer.subarray(8)) !== MAGIC) {
		return [];
	}
	const blockSize = readU64le(footer, 0);
	// Block: u64 size, id-value pairs, u64 size, magic. `size` excludes the first u64.
	const pairs = apk.readRange(directory - blockSize - 8, blockSize + 8 - 24);
	const found: SignerCertificate[] = [];
	let p = 8;
	while (p + 12 <= pairs.length) {
		const length = readU64le(pairs, p);
		const id = readU32le(pairs, p + 8);
		const scheme = SCHEME_IDS[id];
		if (scheme) {
			found.push(
				...certificatesOfScheme(pairs.subarray(p + 12, p + 8 + length), scheme)
			);
		}
		p += 8 + length;
	}
	return found;
}

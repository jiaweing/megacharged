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

/** The certificate every APK of a release must be signed with. */
export interface SignerPin {
	country: string;
	organization: string;
	/** SHA-256 fingerprint of the DER certificate, colon separated. */
	sha256: string;
}

/** Supercell's mo.co signing certificate (subject C=FI, O=Supercell). */
export const SUPERCELL_SIGNER: SignerPin = {
	country: "FI",
	organization: "Supercell",
	sha256:
		"E0:BD:90:B0:7F:E7:92:98:32:CF:D9:74:0C:13:97:9A:D1:39:7E:DC:65:3A:53:14:C9:E8:05:4F:16:28:31:51",
};

const subjectField = (subject: string, name: string): string | undefined =>
	subject
		.split(", ")
		.find((part) => part.startsWith(`${name}=`))
		?.slice(name.length + 1);

/**
 * Why a set of APKs is not a genuine release: every APK must carry a v2 or
 * v3 signature, and every signer certificate must be the pinned one with
 * the pinned subject. An empty list means all APKs pass.
 */
export function signerProblems(
	apks: { certificates: SignerCertificate[]; label: string }[],
	pin: SignerPin = SUPERCELL_SIGNER
): string[] {
	if (apks.length === 0) {
		return ["no APK found"];
	}
	const problems: string[] = [];
	for (const { label, certificates } of apks) {
		if (certificates.length === 0) {
			problems.push(`${label}: no v2 or v3 signature`);
		}
		for (const { sha256, subject } of certificates) {
			if (sha256 !== pin.sha256) {
				problems.push(
					`${label}: signer certificate ${sha256} is not the pinned one`
				);
			}
			if (
				subjectField(subject, "C") !== pin.country ||
				subjectField(subject, "O") !== pin.organization
			) {
				problems.push(
					`${label}: signer ${subject} is not C=${pin.country}, O=${pin.organization}`
				);
			}
		}
	}
	return problems;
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

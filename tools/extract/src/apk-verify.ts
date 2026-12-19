import {
	constants,
	createHash,
	createPublicKey,
	type KeyObject,
	verify,
	X509Certificate,
} from "node:crypto";

import {
	type ApkSigner,
	readSigningBlock,
	type SignerCertificate,
} from "./apk-signature";
import { readU16le } from "./byte-reader";
import type { ZipFile } from "./zip";

/**
 * APK Signature Scheme v2 and v3 verification, as Android does it
 * (source.android.com, "APK Signature Scheme v2", section "Verification"):
 * for every signer of the block
 * - the signature over the signed data verifies with the signer's key,
 * - that key is the key of the signer's certificate,
 * - the content digest inside the signed data equals the digest of this
 *   file's bytes: the zip entries, the central directory and the end
 *   record, in 1 MB chunks.
 * Only then is the certificate reported, so a pin on it means the bytes were
 * signed by the holder of that certificate's key. One changed byte anywhere
 * outside the signing block fails the digest; a changed block fails the
 * signature.
 */

type DigestName = "sha256" | "sha512";

interface Algorithm {
	digest: DigestName;
	/** Key type the signature needs, as node names it. */
	keyTypes: readonly string[];
	padding?: number;
	saltLength?: number;
}

const RSA = ["rsa", "rsa-pss"] as const;
const { RSA_PKCS1_PADDING, RSA_PKCS1_PSS_PADDING } = constants;

/**
 * Signature algorithms of the scheme that hash the whole file in chunks.
 * The fs-verity ones (0x0421 to 0x0425) are not supported: a signer that
 * has only those is refused.
 */
const ALGORITHMS: Record<number, Algorithm> = {
	257: {
		digest: "sha256",
		keyTypes: RSA,
		padding: RSA_PKCS1_PSS_PADDING,
		saltLength: 32,
	},
	258: {
		digest: "sha512",
		keyTypes: RSA,
		padding: RSA_PKCS1_PSS_PADDING,
		saltLength: 64,
	},
	259: { digest: "sha256", keyTypes: RSA, padding: RSA_PKCS1_PADDING },
	260: { digest: "sha512", keyTypes: RSA, padding: RSA_PKCS1_PADDING },
	513: { digest: "sha256", keyTypes: ["ec"] },
	514: { digest: "sha512", keyTypes: ["ec"] },
	769: { digest: "sha256", keyTypes: ["dsa"] },
};

const CHUNK_BYTES = 1024 ** 2;
const CHUNK_PREFIX = 0xa5;
const TOP_PREFIX = 0x5a;
/** Chunks hashed between two pauses that let timers (the lock heartbeat) run. */
const CHUNKS_PER_TURN = 64;
const U32_MAX = 0xff_ff_ff_ff;
/** Offset of the "central directory offset" field in the end record. */
const EOCD_DIRECTORY_OFFSET = 16;
/** The end record without its comment, and where the comment's length is. */
const EOCD_BYTES = 22;
const EOCD_COMMENT_LENGTH = 20;

export interface ApkSignatureCheck {
	/** The certificate of every signer that verified. */
	certificates: SignerCertificate[];
	/** Why the file is not validly signed; empty when every signer verified. */
	problems: string[];
}

const u32le = (value: number): Buffer => {
	const bytes = Buffer.alloc(4);
	bytes.writeUInt32LE(value);
	return bytes;
};

/** One part of the signed content: its length and a reader of its bytes. */
interface Part {
	length: number;
	read: (at: number, n: number) => Uint8Array;
}

const nextTurn = (): Promise<void> =>
	new Promise((done) => {
		setImmediate(done);
	});

/**
 * The scheme's digest of the file: every part cut into 1 MB chunks, each
 * chunk hashed as 0xa5, its length, its bytes; the result is the hash of
 * 0x5a, the chunk count and the chunk digests. The parts are the zip
 * entries (up to the signing block), the central directory, and the end
 * record with its directory offset set to the block's offset.
 */
export async function contentDigest(
	apk: ZipFile,
	blockOffset: number,
	digest: DigestName
): Promise<Buffer> {
	const { centralDirectoryOffset, centralDirectorySize, eocdOffset, fileSize } =
		apk.layout;
	const end = Buffer.from(apk.readRange(eocdOffset, fileSize - eocdOffset));
	end.writeUInt32LE(blockOffset, EOCD_DIRECTORY_OFFSET);
	const parts: Part[] = [
		{ length: blockOffset, read: (at, n) => apk.readRange(at, n) },
		{
			length: centralDirectorySize,
			read: (at, n) => apk.readRange(centralDirectoryOffset + at, n),
		},
		{ length: end.length, read: (at, n) => end.subarray(at, at + n) },
	];
	const count = parts.reduce(
		(sum, part) => sum + Math.ceil(part.length / CHUNK_BYTES),
		0
	);
	const top = createHash(digest)
		.update(Buffer.from([TOP_PREFIX]))
		.update(u32le(count));
	let hashed = 0;
	for (const part of parts) {
		for (let at = 0; at < part.length; at += CHUNK_BYTES) {
			const length = Math.min(CHUNK_BYTES, part.length - at);
			top.update(
				createHash(digest)
					.update(Buffer.from([CHUNK_PREFIX]))
					.update(u32le(length))
					.update(part.read(at, length))
					.digest()
			);
			hashed += 1;
			if (hashed % CHUNKS_PER_TURN === 0) {
				// biome-ignore lint/performance/noAwaitInLoops: a pause between runs of chunks, so a multi-gigabyte APK does not hold the process
				await nextTurn();
			}
		}
	}
	return top.digest();
}

const sameBytes = (a: Uint8Array, b: Uint8Array): boolean =>
	a.length === b.length && Buffer.compare(a, b) === 0;

const spki = (key: KeyObject): Buffer =>
	key.export({ format: "der", type: "spki" });

/** The signer's certificate and its key, when the block's key is that key. */
function signerKey(
	signer: ApkSigner
): { certificate: X509Certificate; key: KeyObject } | string {
	const [der] = signer.certificates;
	if (!der) {
		return "the signer has no certificate";
	}
	let certificate: X509Certificate;
	let stated: KeyObject;
	try {
		certificate = new X509Certificate(Buffer.from(der));
		stated = createPublicKey({
			format: "der",
			key: Buffer.from(signer.publicKey),
			type: "spki",
		});
	} catch (error) {
		return `the signer's certificate or key cannot be read (${(error as Error).message})`;
	}
	const key = certificate.publicKey;
	return sameBytes(spki(key), spki(stated))
		? { certificate, key }
		: "the signer's key is not the key of its certificate";
}

const sameAlgorithms = (signer: ApkSigner): boolean =>
	signer.digests.length === signer.signatures.length &&
	signer.digests.every(
		(digest, i) => digest.algorithm === signer.signatures[i]?.algorithm
	);

function signatureHolds(
	algorithm: Algorithm,
	key: KeyObject,
	signer: ApkSigner,
	signature: Uint8Array
): boolean {
	if (!algorithm.keyTypes.includes(key.asymmetricKeyType ?? "")) {
		return false;
	}
	try {
		return verify(
			algorithm.digest,
			signer.signedData,
			algorithm.padding === undefined
				? key
				: { key, padding: algorithm.padding, saltLength: algorithm.saltLength },
			signature
		);
	} catch {
		return false;
	}
}

/**
 * Checks one signer. Every signature of an algorithm this code knows must
 * verify and its content digest must match; a signer with none is refused.
 */
async function signerProblem(
	signer: ApkSigner,
	digestOf: (digest: DigestName) => Promise<Buffer>
): Promise<string | X509Certificate> {
	const found = signerKey(signer);
	if (typeof found === "string") {
		return found;
	}
	if (!sameAlgorithms(signer)) {
		return "the digests and the signatures name different algorithms";
	}
	if (signer.sdk && signer.sdk.outer.join() !== signer.sdk.signed.join()) {
		return "the SDK range differs from the signed one";
	}
	let checked = 0;
	for (const { algorithm: id, signature } of signer.signatures) {
		const algorithm = ALGORITHMS[id];
		if (!algorithm) {
			continue;
		}
		if (!signatureHolds(algorithm, found.key, signer, signature)) {
			return "the signature over the signed data does not verify";
		}
		const stated = signer.digests.find((d) => d.algorithm === id)?.digest;
		// biome-ignore lint/performance/noAwaitInLoops: one file digest per hash name, computed once and shared by the signers
		const actual = await digestOf(algorithm.digest);
		if (!(stated && sameBytes(stated, actual))) {
			return "the file's bytes do not match the signed content digest";
		}
		checked += 1;
	}
	return checked > 0
		? found.certificate
		: "no signature of a supported algorithm";
}

/**
 * Verifies the v2, v3 and v3.1 signatures of an APK. Every signer in the
 * block must verify; the certificates returned are those of the signers
 * that did, so the caller's pin is a pin on who signed these exact bytes.
 */
export async function verifyApkSignature(
	apk: ZipFile
): Promise<ApkSignatureCheck> {
	const { layout } = apk;
	let block: ReturnType<typeof readSigningBlock>;
	try {
		block = readSigningBlock(apk);
	} catch (error) {
		return { certificates: [], problems: [(error as Error).message] };
	}
	if (!block || block.signers.length === 0) {
		return { certificates: [], problems: [] };
	}
	if (layout.zip64 || block.offset > U32_MAX) {
		return {
			certificates: [],
			problems: ["a zip64 APK cannot carry a v2 or v3 signature"],
		};
	}
	if (
		layout.centralDirectoryOffset + layout.centralDirectorySize !==
		layout.eocdOffset
	) {
		return {
			certificates: [],
			problems: ["bytes lie between the central directory and the end record"],
		};
	}
	const end = apk.readRange(layout.eocdOffset, EOCD_BYTES);
	if (
		layout.eocdOffset + EOCD_BYTES + readU16le(end, EOCD_COMMENT_LENGTH) !==
		layout.fileSize
	) {
		return {
			certificates: [],
			problems: ["the end record's comment does not end at the file's end"],
		};
	}
	const blockOffset = block.offset;
	const digests = new Map<DigestName, Promise<Buffer>>();
	const digestOf = (name: DigestName): Promise<Buffer> => {
		const known = digests.get(name) ?? contentDigest(apk, blockOffset, name);
		digests.set(name, known);
		return known;
	};
	const certificates: SignerCertificate[] = [];
	const problems: string[] = [];
	for (const signer of block.signers) {
		// biome-ignore lint/performance/noAwaitInLoops: the signers share the file digests, so they are checked one after the other
		const result = await signerProblem(signer, digestOf);
		if (typeof result === "string") {
			problems.push(`${signer.scheme} signature: ${result}`);
			continue;
		}
		certificates.push({
			scheme: signer.scheme,
			sha256: result.fingerprint256,
			subject: result.subject.replaceAll("\n", ", "),
		});
	}
	return { certificates, problems };
}

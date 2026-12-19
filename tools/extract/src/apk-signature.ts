import { readU32le, readU64le } from "./byte-reader";
import type { ZipFile } from "./zip";

const MAGIC = "APK Sig Block 42";
const SCHEME_IDS: Record<number, string> = {
	462663009: "v3.1",
	1896449818: "v2",
	4031998144: "v3",
};
/** Size field (8), size field again (8) and the magic (16) at the block's end. */
const FOOTER_BYTES = 24;
/** Smallest block: both size fields and the magic. */
const MIN_BLOCK_BYTES = 32;
/**
 * Largest signing block read into memory. A real block is a few kilobytes,
 * or a few megabytes with padding; the size field is a claim of the file.
 */
const MAX_BLOCK_BYTES = 64 * 1024 ** 2;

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
 * the pinned subject. An empty list means all APKs pass. The certificates
 * must come from verifyApkSignature (apk-verify.ts): a certificate that is
 * only listed in a file proves nothing about the file's bytes.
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

/** One signer of a v2, v3 or v3.1 block, as the file states it (unverified). */
export interface ApkSigner {
	/** DER certificates of the signed data; the first one is the signer's. */
	certificates: Uint8Array[];
	/** Content digests of the signed data, by signature algorithm. */
	digests: { algorithm: number; digest: Uint8Array }[];
	/** SubjectPublicKeyInfo (DER) the block states for the signer. */
	publicKey: Uint8Array;
	scheme: string;
	/** v3 only: the SDK range next to the signed data and the one inside it. */
	sdk?: { outer: [number, number]; signed: [number, number] };
	signatures: { algorithm: number; signature: Uint8Array }[];
	/** The exact bytes the signatures are made over. */
	signedData: Uint8Array;
}

export interface SigningBlock {
	/** Offset of the block in the file; the zip entries end here. */
	offset: number;
	signers: ApkSigner[];
}

const bad = (what: string): never => {
	throw new Error(`bad APK signing block: ${what}`);
};

/** Strict cursor over signing block bytes: any read past the end is an error. */
class BlockReader {
	private readonly bytes: Uint8Array;
	private at = 0;

	constructor(bytes: Uint8Array) {
		this.bytes = bytes;
	}

	get ended(): boolean {
		return this.at === this.bytes.length;
	}

	u32(): number {
		if (this.at + 4 > this.bytes.length) {
			bad("a number is cut short");
		}
		const value = readU32le(this.bytes, this.at);
		this.at += 4;
		return value;
	}

	/** One u32 length-prefixed item. */
	item(): Uint8Array {
		const length = this.u32();
		if (this.at + length > this.bytes.length) {
			bad("an item is longer than its container");
		}
		const value = this.bytes.subarray(this.at, this.at + length);
		this.at += length;
		return value;
	}

	/** Every length-prefixed item up to the end of the bytes. */
	items(): Uint8Array[] {
		const found: Uint8Array[] = [];
		while (!this.ended) {
			found.push(this.item());
		}
		return found;
	}
}

const itemsOf = (bytes: Uint8Array): Uint8Array[] =>
	new BlockReader(bytes).items();

/** Items of (u32 algorithm, length-prefixed value), as digests and signatures are. */
const algorithmItems = (
	bytes: Uint8Array
): { algorithm: number; value: Uint8Array }[] =>
	itemsOf(bytes).map((item) => {
		const reader = new BlockReader(item);
		return { algorithm: reader.u32(), value: reader.item() };
	});

function parseSigner(bytes: Uint8Array, scheme: string): ApkSigner {
	const versioned = scheme !== "v2";
	const outer = new BlockReader(bytes);
	const signedData = outer.item();
	const outerSdk: [number, number] | undefined = versioned
		? [outer.u32(), outer.u32()]
		: undefined;
	const signatures = algorithmItems(outer.item());
	const publicKey = outer.item();
	if (!outer.ended) {
		bad("a signer has bytes after its public key");
	}
	const signed = new BlockReader(signedData);
	const digests = algorithmItems(signed.item());
	const certificates = itemsOf(signed.item());
	const signedSdk: [number, number] | undefined = versioned
		? [signed.u32(), signed.u32()]
		: undefined;
	/* The additional attributes follow; they are signed and not used here. */
	return {
		certificates,
		digests: digests.map(({ algorithm, value }) => ({
			algorithm,
			digest: value,
		})),
		publicKey,
		scheme,
		sdk:
			outerSdk && signedSdk
				? { outer: outerSdk, signed: signedSdk }
				: undefined,
		signatures: signatures.map(({ algorithm, value }) => ({
			algorithm,
			signature: value,
		})),
		signedData,
	};
}

/**
 * Reads the APK Signing Block that lies right before the central directory:
 * the signers of the schemes v2, v3 and v3.1 as the file states them.
 * Nothing is verified here (apk-verify.ts does that). Returns undefined when
 * the APK has no signing block, and throws when it has a broken one.
 */
export function readSigningBlock(apk: ZipFile): SigningBlock | undefined {
	const directory = apk.layout.centralDirectoryOffset;
	if (directory < MIN_BLOCK_BYTES) {
		return;
	}
	const footer = apk.readRange(directory - FOOTER_BYTES, FOOTER_BYTES);
	if (new TextDecoder().decode(footer.subarray(8)) !== MAGIC) {
		return;
	}
	/* Block: u64 size, id-value pairs, u64 size, magic. `size` leaves out the first u64. */
	const size = readU64le(footer, 0);
	if (size < FOOTER_BYTES || size > MAX_BLOCK_BYTES || size + 8 > directory) {
		bad(`a size of ${size} bytes`);
	}
	const offset = directory - size - 8;
	const block = apk.readRange(offset, size + 8 - FOOTER_BYTES);
	if (readU64le(block, 0) !== size) {
		bad("its two size fields differ");
	}
	const signers: ApkSigner[] = [];
	let p = 8;
	while (p < block.length) {
		if (p + 12 > block.length) {
			bad("a pair is cut short");
		}
		const length = readU64le(block, p);
		if (length < 4 || p + 8 + length > block.length) {
			bad("a pair is longer than the block");
		}
		const scheme = SCHEME_IDS[readU32le(block, p + 8)];
		if (scheme) {
			const value = block.subarray(p + 12, p + 8 + length);
			const lists = itemsOf(value);
			if (lists.length !== 1) {
				bad(`the ${scheme} value is not one list of signers`);
			}
			for (const signer of itemsOf(lists[0] as Uint8Array)) {
				signers.push(parseSigner(signer, scheme));
			}
		}
		p += 8 + length;
	}
	return { offset, signers };
}

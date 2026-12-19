import {
	constants,
	createHash,
	generateKeyPairSync,
	type KeyObject,
	sign,
} from "node:crypto";

/*
 * Signs test APKs the way apksigner does (APK Signature Scheme v2 and v3),
 * with a key and a self-signed certificate made for the test run. No key is
 * kept in the repo.
 */

export interface TestSigner {
	/** DER certificate of the key. */
	certificate: Buffer;
	privateKey: KeyObject;
	/** SubjectPublicKeyInfo (DER) of the key. */
	publicKey: Buffer;
	/** SHA-256 fingerprint of the certificate, colon separated like the pin. */
	sha256: string;
}

export type SignatureAlgorithm =
	| "ecdsa-sha256"
	| "rsa-pkcs1-sha256"
	| "rsa-pss";

export interface SignOptions {
	algorithm?: SignatureAlgorithm;
	/** Lists this certificate instead of the signer's own (a swapped certificate). */
	listedCertificate?: Uint8Array;
	scheme?: "v2" | "v3";
	/** Changes the signed data after it was signed. */
	tamperSignedData?: boolean;
}

const SCHEME_ID = { v2: 0x71_09_87_1a, v3: 0xf0_53_68_c0 } as const;
const ALGORITHM_ID: Record<SignatureAlgorithm, number> = {
	"ecdsa-sha256": 0x02_01,
	"rsa-pkcs1-sha256": 0x01_03,
	"rsa-pss": 0x01_01,
};
const CHUNK = 1024 ** 2;
const EOCD_BYTES = 22;
/** Offset of the content digest in the signed data (four u32 fields come first). */
const FIRST_DIGEST_BYTE = 16;
const OID_ECDSA_SHA256 = [0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02];
const OID_RSA_SHA256 = [0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x0b];
const OID_COUNTRY = [0x55, 0x04, 0x06];
const OID_ORGANIZATION = [0x55, 0x04, 0x0a];

const derLength = (length: number): number[] => {
	if (length < 0x80) {
		return [length];
	}
	const bytes: number[] = [];
	for (let rest = length; rest > 0; rest = Math.floor(rest / 256)) {
		bytes.unshift(rest % 256);
	}
	return [0x80 | bytes.length, ...bytes];
};

const der = (tag: number, ...parts: (Uint8Array | number[])[]): Buffer => {
	const body = Buffer.concat(parts.map((part) => Buffer.from(part)));
	return Buffer.concat([Buffer.from([tag, ...derLength(body.length)]), body]);
};

const sequence = (...parts: Uint8Array[]): Buffer => der(0x30, ...parts);
const oid = (bytes: number[]): Buffer => der(0x06, bytes);
const nameField = (type: number[], tag: number, text: string): Buffer =>
	der(0x31, sequence(oid(type), der(tag, Buffer.from(text))));

/** A self-signed certificate (C=<country>, O=<organization>) for the key. */
function selfSigned(
	privateKey: KeyObject,
	publicKey: Buffer,
	country: string,
	organization: string
): Buffer {
	const rsa = privateKey.asymmetricKeyType === "rsa";
	const algorithm = rsa
		? sequence(oid(OID_RSA_SHA256), der(0x05))
		: sequence(oid(OID_ECDSA_SHA256));
	const name = sequence(
		nameField(OID_COUNTRY, 0x13, country),
		nameField(OID_ORGANIZATION, 0x0c, organization)
	);
	const tbs = sequence(
		der(0xa0, der(0x02, [2])),
		der(0x02, [1]),
		algorithm,
		name,
		sequence(
			der(0x17, Buffer.from("250101000000Z")),
			der(0x17, Buffer.from("450101000000Z"))
		),
		name,
		publicKey
	);
	const signature = sign("sha256", tbs, privateKey);
	return sequence(tbs, algorithm, der(0x03, [0], signature));
}

export function makeSigner(
	kind: "ec" | "rsa" = "ec",
	country = "XX",
	organization = "mocodb test"
): TestSigner {
	const { privateKey, publicKey } =
		kind === "ec"
			? generateKeyPairSync("ec", { namedCurve: "prime256v1" })
			: generateKeyPairSync("rsa", { modulusLength: 2048 });
	const spki = publicKey.export({ format: "der", type: "spki" });
	const certificate = selfSigned(privateKey, spki, country, organization);
	const hex = createHash("sha256").update(certificate).digest("hex");
	return {
		certificate,
		privateKey,
		publicKey: spki,
		sha256: (hex.toUpperCase().match(/../g) ?? []).join(":"),
	};
}

const u32 = (value: number): Buffer => {
	const bytes = Buffer.alloc(4);
	bytes.writeUInt32LE(value);
	return bytes;
};
const u64 = (value: number): Buffer => {
	const bytes = Buffer.alloc(8);
	bytes.writeBigUInt64LE(BigInt(value));
	return bytes;
};
const prefixed = (...parts: Uint8Array[]): Buffer => {
	const body = Buffer.concat(parts);
	return Buffer.concat([u32(body.length), body]);
};

/** The scheme's digest: 1 MB chunks of every part, then the digest of those. */
function contentDigest(parts: Uint8Array[]): Buffer {
	const chunks: Buffer[] = [];
	for (const part of parts) {
		for (let at = 0; at < part.length; at += CHUNK) {
			const chunk = part.subarray(at, at + CHUNK);
			chunks.push(
				createHash("sha256")
					.update(Buffer.from([0xa5]))
					.update(u32(chunk.length))
					.update(chunk)
					.digest()
			);
		}
	}
	return createHash("sha256")
		.update(Buffer.from([0x5a]))
		.update(u32(chunks.length))
		.update(Buffer.concat(chunks))
		.digest();
}

const signData = (
	data: Buffer,
	signer: TestSigner,
	algorithm: SignatureAlgorithm
): Buffer =>
	algorithm === "rsa-pss"
		? sign("sha256", data, {
				key: signer.privateKey,
				padding: constants.RSA_PKCS1_PSS_PADDING,
				saltLength: 32,
			})
		: sign("sha256", data, signer.privateKey);

/**
 * Signs an unsigned zip (as buildZip writes it, no end comment): the signing
 * block goes between the entries and the central directory, and the end
 * record points at the moved directory.
 */
export function signApk(
	zip: Uint8Array,
	signer: TestSigner,
	options: SignOptions = {}
): Uint8Array {
	const {
		algorithm = signer.privateKey.asymmetricKeyType === "rsa"
			? "rsa-pkcs1-sha256"
			: "ecdsa-sha256",
		scheme = "v2",
	} = options;
	const file = Buffer.from(zip);
	const end = file.subarray(file.length - EOCD_BYTES);
	const directoryOffset = end.readUInt32LE(16);
	const entries = file.subarray(0, directoryOffset);
	const directory = file.subarray(directoryOffset, file.length - EOCD_BYTES);
	/* The block starts where the directory was, so `end` already names its offset. */
	const digest = contentDigest([entries, directory, end]);
	const id = u32(ALGORITHM_ID[algorithm]);
	const sdk = scheme === "v3" ? [u32(24), u32(0x7f_ff_ff_ff)] : [];
	const signedData = Buffer.concat([
		prefixed(prefixed(id, prefixed(digest))),
		prefixed(prefixed(options.listedCertificate ?? signer.certificate)),
		...sdk,
		prefixed(),
	]);
	const signature = signData(signedData, signer, algorithm);
	if (options.tamperSignedData) {
		signedData.writeUInt8(
			signedData.readUInt8(FIRST_DIGEST_BYTE) ^ 1,
			FIRST_DIGEST_BYTE
		);
	}
	const value = prefixed(
		prefixed(
			prefixed(signedData),
			...sdk,
			prefixed(prefixed(id, prefixed(signature))),
			prefixed(signer.publicKey)
		)
	);
	const pair = Buffer.concat([
		u64(value.length + 4),
		u32(SCHEME_ID[scheme]),
		value,
	]);
	const size = u64(pair.length + 24);
	const block = Buffer.concat([
		size,
		pair,
		size,
		Buffer.from("APK Sig Block 42"),
	]);
	const movedEnd = Buffer.from(end);
	movedEnd.writeUInt32LE(directoryOffset + block.length, 16);
	return new Uint8Array(Buffer.concat([entries, block, directory, movedEnd]));
}

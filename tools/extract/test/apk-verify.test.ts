import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { signerProblems } from "../src/apk-signature";
import { openApkSource } from "../src/apk-source";
import { verifyApkSignature } from "../src/apk-verify";
import { ZipFile } from "../src/zip";
import {
	makeSigner,
	type SignOptions,
	signApk,
	type TestSigner,
} from "./apk-signer";
import {
	buildSigningBlock,
	buildZip,
	fixture,
	tempDir,
	writeTemp,
} from "./helpers";

/*
 * The signature gate of the update job: a certificate counts only when its
 * key signed the file's bytes. Every change to a signed file must fail.
 */

const EC = makeSigner("ec");
const RSA = makeSigner("rsa");
const TEXT = new TextEncoder().encode("the quick brown fox ".repeat(40));
const FILES = [
	{ data: new Uint8Array([1, 2, 3]), name: "AndroidManifest.xml" },
	{ data: TEXT, deflate: true, name: "assets/text.txt" },
	{ data: TEXT, name: "assets/stored.txt" },
];
const UNSIGNED = buildZip(FILES);
const CENTRAL_SIGNATURE = Buffer.from([0x50, 0x4b, 0x01, 0x02]);

const check = async (apk: Uint8Array) => {
	const zip = ZipFile.open(writeTemp(tempDir(), "test.apk", apk));
	try {
		return await verifyApkSignature(zip);
	} finally {
		zip.close();
	}
};

const signed = (signer: TestSigner, options?: SignOptions): Uint8Array =>
	signApk(UNSIGNED, signer, options);

const changed = (apk: Uint8Array, at: number): Uint8Array => {
	const copy = Uint8Array.from(apk);
	copy[at] = (copy[at] as number) ^ 0x20;
	return copy;
};

/** Offset of `text` in the file: inside the stored entry's data. */
const offsetOf = (apk: Uint8Array, text: string, from = 0): number =>
	Buffer.from(apk).indexOf(text, from);

describe("verifyApkSignature", () => {
	test("accepts a v2 and a v3 signature and reports the signer's certificate", async () => {
		for (const scheme of ["v2", "v3"] as const) {
			// biome-ignore lint/performance/noAwaitInLoops: two small cases, one after the other
			const result = await check(signed(EC, { scheme }));
			expect(result.problems).toEqual([]);
			expect(result.certificates).toEqual([
				{ scheme, sha256: EC.sha256, subject: "C=XX, O=mocodb test" },
			]);
		}
	});

	test("accepts RSA signatures with PKCS1 and with PSS padding", async () => {
		for (const algorithm of ["rsa-pkcs1-sha256", "rsa-pss"] as const) {
			// biome-ignore lint/performance/noAwaitInLoops: two small cases, one after the other
			const result = await check(signed(RSA, { algorithm }));
			expect(result.problems).toEqual([]);
			expect(result.certificates.map((c) => c.sha256)).toEqual([RSA.sha256]);
		}
	});

	test("rejects a signed APK with one changed byte in an entry", async () => {
		const apk = signed(EC);
		const result = await check(changed(apk, offsetOf(apk, "quick brown")));
		expect(result.certificates).toEqual([]);
		expect(result.problems).toEqual([
			"v2 signature: the file's bytes do not match the signed content digest",
		]);
	});

	test("rejects a changed central directory and a changed end record", async () => {
		const apk = signed(EC);
		const directory = Buffer.from(apk).lastIndexOf(CENTRAL_SIGNATURE);
		/* A later name in the directory, and the disk number of the end record. */
		const name = offsetOf(apk, "assets/stored.txt", directory);
		for (const at of [name + 8, apk.length - 18]) {
			// biome-ignore lint/performance/noAwaitInLoops: two small cases, one after the other
			const result = await check(changed(apk, at));
			expect(result.certificates).toEqual([]);
			expect(result.problems.join()).toContain("signed content digest");
		}
	});

	test("rejects a signing block moved onto other content", async () => {
		const apk = Buffer.from(signed(EC));
		const end = apk.indexOf("APK Sig Block 42") + 16;
		const size = Number(apk.readBigUInt64LE(end - 24)) + 8;
		const block = apk.subarray(end - size, end);
		const other = buildZip(
			[{ data: new Uint8Array([9, 9, 9]), name: "AndroidManifest.xml" }],
			block
		);
		const result = await check(other);
		expect(result.certificates).toEqual([]);
		expect(result.problems.join()).toContain("signed content digest");
	});

	test("rejects a swapped certificate: the key that signed is not its key", async () => {
		const result = await check(
			signed(EC, { listedCertificate: RSA.certificate })
		);
		expect(result.certificates).toEqual([]);
		expect(result.problems).toEqual([
			"v2 signature: the signer's key is not the key of its certificate",
		]);
	});

	test("rejects signed data changed after signing", async () => {
		const result = await check(signed(EC, { tamperSignedData: true }));
		expect(result.certificates).toEqual([]);
		expect(result.problems).toEqual([
			"v2 signature: the signature over the signed data does not verify",
		]);
	});

	test("rejects a block that only lists a certificate (the old gate's blind spot)", async () => {
		const der = readFileSync(fixture("fixture-cert.der"));
		const result = await check(buildZip(FILES, buildSigningBlock(der)));
		expect(result.certificates).toEqual([]);
		expect(result.problems).toHaveLength(1);
		expect(result.problems[0]).toContain("bad APK signing block");
		expect(
			signerProblems([{ certificates: result.certificates, label: "a.apk" }])
		).toEqual(["a.apk: no v2 or v3 signature"]);
	});

	test("rejects bytes added after the end record", async () => {
		const apk = signed(EC);
		const longer = new Uint8Array(apk.length + 4);
		longer.set(apk);
		const result = await check(longer);
		expect(result.certificates).toEqual([]);
		expect(result.problems).toHaveLength(1);
	});

	test("an unsigned zip has no certificate, so the gate refuses it", async () => {
		const result = await check(UNSIGNED);
		expect(result).toEqual({ certificates: [], problems: [] });
		expect(
			signerProblems([{ certificates: result.certificates, label: "a.apk" }])
		).toEqual(["a.apk: no v2 or v3 signature"]);
	});
});

/** Sets the directory's unpacked size of the entry `name` to `size`. */
const claimSize = (zip: Uint8Array, name: string, size: number): Uint8Array => {
	const copy = Buffer.from(zip);
	const directory = copy.lastIndexOf(
		CENTRAL_SIGNATURE,
		copy.indexOf(name, copy.indexOf(name) + 1)
	);
	copy.writeUInt32LE(size, directory + 24);
	return new Uint8Array(copy);
};

describe("zip size limits", () => {
	const BIG = new Uint8Array(200_000);

	test("an entry that inflates past its stated size is refused in memory", () => {
		const zip = claimSize(
			buildZip([{ data: BIG, deflate: true, name: "assets/big.bin" }]),
			"assets/big.bin",
			1000
		);
		const file = ZipFile.open(writeTemp(tempDir(), "bomb.zip", zip));
		expect(() => file.read("assets/big.bin")).toThrow(
			"does not inflate to its 1000 bytes"
		);
		file.close();
	});

	test("extractTo stops at the stated size and refuses an entry over the limit", async () => {
		const dir = tempDir();
		const lying = ZipFile.open(
			writeTemp(
				dir,
				"bomb.zip",
				claimSize(
					buildZip([{ data: BIG, deflate: true, name: "big.apk" }]),
					"big.apk",
					1000
				)
			)
		);
		await expect(
			lying.extractTo("big.apk", join(dir, "out.apk"))
		).rejects.toThrow("larger than its 1000 bytes");
		lying.close();
		const honest = ZipFile.open(
			writeTemp(
				dir,
				"honest.zip",
				buildZip([{ data: BIG, deflate: true, name: "big.apk" }])
			)
		);
		await expect(
			honest.extractTo("big.apk", join(dir, "refused.apk"), 100_000)
		).rejects.toThrow("over the limit of 100000");
		expect(existsSync(join(dir, "refused.apk"))).toBe(false);
		await honest.extractTo("big.apk", join(dir, "whole.apk"), 200_000);
		expect(statSync(join(dir, "whole.apk")).size).toBe(200_000);
		honest.close();
	});

	test("a bundle whose inner APKs are over the limits is refused before unpacking", async () => {
		const dir = tempDir();
		const bundle = writeTemp(
			dir,
			"game.xapk",
			buildZip([
				{ data: BIG, deflate: true, name: "base.apk" },
				{ data: BIG, deflate: true, name: "assets.apk" },
			])
		);
		await expect(
			openApkSource(bundle, join(dir, "one"), { maxApkBytes: 100_000 })
		).rejects.toThrow("over the limit of 100000");
		await expect(
			openApkSource(bundle, join(dir, "all"), { maxTotalBytes: 300_000 })
		).rejects.toThrow("unpack to 400000 bytes, over the limit of 300000");
		expect(existsSync(join(dir, "all", "base.apk"))).toBe(false);
	});
});

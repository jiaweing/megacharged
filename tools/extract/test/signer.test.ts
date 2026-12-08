import { describe, expect, test } from "bun:test";

import {
	type SignerCertificate,
	SUPERCELL_SIGNER,
	signerProblems,
} from "../src/apk-signature";

/* The pinned signer check that gates every bundle of the update job. */

const genuine: SignerCertificate = {
	scheme: "v2",
	sha256: SUPERCELL_SIGNER.sha256,
	subject: "C=FI, O=Supercell, OU=, CN=",
};
const apk = (label: string, certificates: SignerCertificate[]) => ({
	certificates,
	label,
});

describe("signerProblems", () => {
	test("passes when every APK carries the pinned Supercell certificate", () => {
		expect(
			signerProblems([
				apk("base.apk", [genuine, { ...genuine, scheme: "v3" }]),
				apk("split_config.en.apk", [genuine]),
			])
		).toEqual([]);
	});

	test("refuses an APK without a signature", () => {
		expect(
			signerProblems([apk("base.apk", [genuine]), apk("extra.apk", [])])
		).toEqual(["extra.apk: no v2 or v3 signature"]);
	});

	test("refuses another certificate even with the same subject", () => {
		const forged = { ...genuine, sha256: "13:2C:40:D0" };
		expect(signerProblems([apk("base.apk", [forged])])).toEqual([
			"base.apk: signer certificate 13:2C:40:D0 is not the pinned one",
		]);
	});

	test("refuses a pinned digest with another subject", () => {
		const renamed = { ...genuine, subject: "C=US, O=Someone" };
		expect(signerProblems([apk("base.apk", [renamed])])).toEqual([
			"base.apk: signer C=US, O=Someone is not C=FI, O=Supercell",
		]);
	});

	test("refuses an empty bundle", () => {
		expect(signerProblems([])).toEqual(["no APK found"]);
	});

	test("takes another pin, as the tests of the update job do", () => {
		const pin = { country: "XX", organization: "Fixture", sha256: "AA:BB" };
		const cert = { scheme: "v2", sha256: "AA:BB", subject: "C=XX, O=Fixture" };
		expect(signerProblems([apk("a.apk", [cert])], pin)).toEqual([]);
	});
});

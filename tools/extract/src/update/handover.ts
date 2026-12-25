import { statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type { UpdateBundle, UpdateStep } from "@mocodb/game-data/update";

import type { SignerCertificate } from "../apk-signature";
import { ART_DIR } from "../art/art-files";
import { type ExtractManifest, sha256File } from "../extract";
import { UpdateFailure } from "./outcome";
import { extractTarGz, writeTarGz } from "./tar";

/**
 * The hand-over between the two hosts: `extract` on build-1 writes one
 * tarball with only what the import reads (never the unpacked APKs) and a
 * small JSON file next to it; `import` on the box checks the tarball's
 * SHA-256 before it unpacks anything.
 */

/** Top-level entries of the extracted data that the import reads. */
export const HANDOVER_ENTRIES = [
	"manifest.json",
	"tables",
	"localization",
	"worlds",
	"maps",
	"events",
	ART_DIR,
] as const;
const MB = 1024 ** 2;
/**
 * Largest unpacked size accepted, in all and for one file. 14.4.0 unpacked to
 * 119 MB with its first 3D models, and its largest file is under 2 MB.
 */
export const MAX_UNPACKED_BYTES = 1024 * MB;
export const MAX_UNPACKED_FILE_BYTES = 64 * MB;

export interface HandoverInfo {
	bundle: UpdateBundle;
	contentVersion: string;
	createdAt: string;
	gameVersion: string;
	/** Distinct signer certificates of the bundle's APKs. */
	signers: SignerCertificate[];
	steps: UpdateStep[];
	tarball: { file: string; sha256: string; size: number };
}

export interface HandoverFiles {
	json: string;
	sha256: string;
	size: number;
	tarball: string;
}

const distinctSigners = (manifest: ExtractManifest): SignerCertificate[] => [
	...new Map(
		manifest.apks
			.flatMap((apk) => apk.certificates)
			.map((cert) => [`${cert.scheme} ${cert.sha256}`, cert])
	).values(),
];

/** Writes the tarball and its JSON file into `outDir`. */
export async function writeHandover(
	dataDir: string,
	outDir: string,
	manifest: ExtractManifest,
	bundle: UpdateBundle,
	steps: UpdateStep[]
): Promise<HandoverFiles> {
	const name = `mocodb-${manifest.contentVersion}`;
	const tarball = join(outDir, `${name}.tar.gz`);
	await writeTarGz(dataDir, [...HANDOVER_ENTRIES], tarball);
	const sha256 = await sha256File(tarball);
	const { size } = statSync(tarball);
	const info: HandoverInfo = {
		bundle,
		contentVersion: manifest.contentVersion,
		createdAt: new Date().toISOString(),
		gameVersion: manifest.gameVersion,
		signers: distinctSigners(manifest),
		steps,
		tarball: { file: `${name}.tar.gz`, sha256, size },
	};
	const json = join(outDir, `${name}.json`);
	writeFileSync(json, JSON.stringify(info, null, 1));
	return { json, sha256, size, tarball };
}

/** Checks the tarball's SHA-256 first, then unpacks it into `dest`. */
export async function unpackHandover(
	tarball: string,
	sha256: string,
	dest: string
): Promise<void> {
	const actual = await sha256File(tarball);
	if (actual !== sha256.toLowerCase()) {
		throw new UpdateFailure(
			"refused",
			`tarball SHA-256 is ${actual}, expected ${sha256}; nothing unpacked`
		);
	}
	await extractTarGz(tarball, dest, {
		allowedTop: new Set(HANDOVER_ENTRIES),
		maxBytes: MAX_UNPACKED_BYTES,
		maxFileBytes: MAX_UNPACKED_FILE_BYTES,
	});
}

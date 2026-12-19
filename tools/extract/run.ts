import { resolve } from "node:path";

import { requireArgs } from "./src/args";
import { extractRelease } from "./src/extract";

const USAGE =
	"bun tools/extract/run.ts --apk <apk, apkm, xapk or folder of split apks> --out <folder>";

const args = requireArgs(process.argv.slice(2), ["apk", "out"], USAGE);
const started = performance.now();
const manifest = await extractRelease(resolve(args.apk), resolve(args.out));
const seconds = ((performance.now() - started) / 1000).toFixed(1);

process.stdout.write(
	[
		`game version ${manifest.gameVersion} (content ${manifest.contentVersion})`,
		`input sha256 ${manifest.input.sha256 || "(folder)"}`,
		...manifest.apks.map(
			(apk) =>
				`${apk.label} sha256 ${apk.sha256} signer ${apk.certificates.map((c) => `${c.scheme} ${c.subject} ${c.sha256}`).join("; ") || "none (no v2 or v3 signature that verifies)"}`
		),
		...manifest.apks.flatMap((apk) =>
			(apk.signatureProblems ?? []).map(
				(problem) => `${apk.label} SIGNATURE NOT VALID: ${problem}`
			)
		),
		`${manifest.tables.length} tables, ${manifest.languages.length} languages, ${manifest.worlds.length} worlds, ${manifest.maps.length} maps, ${manifest.events.length} event files`,
		...manifest.failures.map(
			(failure) => `could not read ${failure.file}: ${failure.error}`
		),
		`done in ${seconds}s`,
		"",
	].join("\n")
);

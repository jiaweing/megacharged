import { resolve } from "node:path";

import mongoose from "mongoose";

import { optionalArg, requireArgs } from "./src/args";
import { buildImport } from "./src/import/build";
import { refKey } from "./src/import/entity-factory";
import { ExtractedData } from "./src/import/load";
import { storeVersion } from "./src/import/store";
import { connectDatabase, describeDatabase } from "./src/update/database";
import { isNewer } from "./src/update/state";
import { isVersionString } from "./src/update/store-version";

/*
 * For the proof of the update job's new-version path: imports extracted
 * data relabelled as an older EXAMPLE version, without art and without a
 * few released records, into a scratch database. A following `update.ts
 * run` then sees a newer version, lists the missing records as newly
 * visible and publishes. `--drop-database` drops the scratch database
 * afterwards. Never runs against a database named mocodb.
 */

const USAGE =
	"DATABASE_URL=<scratch database> bun tools/extract/example-version.ts --data <folder written by run.ts> --version <older game version> [--leave-out <released records, default 5>]\n" +
	"DATABASE_URL=<scratch database> bun tools/extract/example-version.ts --drop-database";
const PROTECTED_DATABASE = "mocodb";
const DEFAULT_LEAVE_OUT = 5;

const argv = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!url) {
	throw new Error(`DATABASE_URL must name a scratch database\nusage: ${USAGE}`);
}
const database = describeDatabase(url);
if (database.endsWith(`/${PROTECTED_DATABASE}`)) {
	throw new Error(
		`refusing ${database}: the example version goes only into a scratch database`
	);
}

await connectDatabase(url);
try {
	if (argv.includes("--drop-database")) {
		await mongoose.connection.dropDatabase();
		process.stdout.write(`dropped ${database}\n`);
	} else {
		const args = requireArgs(argv, ["data", "version"], USAGE);
		const leaveOut = Number(
			optionalArg(argv, "leave-out") ?? DEFAULT_LEAVE_OUT
		);
		const data = new ExtractedData(resolve(args.data));
		if (
			!(
				isVersionString(args.version) &&
				isNewer(data.manifest.gameVersion, args.version)
			)
		) {
			throw new Error(
				`--version must be older than the data's ${data.manifest.gameVersion}\nusage: ${USAGE}`
			);
		}
		const build = buildImport(data);
		const left = build.entities
			.filter((entity) => entity.released)
			.map((entity) => refKey(entity))
			.sort()
			.slice(-leaveOut);
		build.entities = build.entities.filter(
			(entity) => !left.includes(refKey(entity))
		);
		for (const entity of build.entities) {
			entity.art = undefined;
		}
		const store = await storeVersion(
			build,
			args.version,
			`${args.version}.0-EXAMPLE`,
			{ unreadableFiles: data.manifest.failures.length }
		);
		process.stdout.write(
			[
				`imported EXAMPLE ${store.gameVersion} into ${database} (no art)`,
				`left out, so they show up as newly visible: ${left.join(", ")}`,
				"",
			].join("\n")
		);
	}
} finally {
	await mongoose.disconnect();
}

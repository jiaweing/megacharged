/**
 * Model test (tear) of the import's store step against a throwaway MongoDB:
 * imports of two game versions in any order, two at once, and readers
 * listing records while an import runs. Run on a machine with a test
 * database (MOCODB_TEST_DATABASE_URL, else the local one on port 27019):
 *
 *   bunx tear test tools/extract/test/import.tear.ts --runs 100
 *
 * The rules it holds the store to:
 * - every live version holds exactly the records of one finished import of
 *   it: nothing lost, nothing left over, nothing twice;
 * - its stored counts match its records, and first and last seen versions
 *   match the live versions a record is in;
 * - a reader never misses a record that the version had before an import
 *   and still has after it.
 */

import {
	assert,
	type Choice,
	choice,
	expect,
	host,
	test,
} from "@anomaly/tear/mbt";
import { latestVersion, listEntities } from "@mocodb/db/game-queries";
import { LOCAL_DATABASE_URL } from "@mocodb/db/local";
import {
	GameChangeModel,
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
	UiArtModel,
} from "@mocodb/db/models/game.model";
import { compareVersions } from "@mocodb/game-data/versions";
import mongoose from "mongoose";

import type { ImportBuild } from "../src/import/build";
import { type DraftEntity, draftEntity } from "../src/import/entity-factory";
import { storeVersion } from "../src/import/store";
import { TEAR_DB_PREFIX } from "./tear-cleanup";

const VERSIONS = ["1.9.0", "1.10.0"] as const;
type Version = (typeof VERSIONS)[number];

/** Three made-up builds that share some weapons and differ in others. */
const BUILDS: readonly (readonly string[])[] = [
	["sword", "bow", "staff"],
	["bow", "staff", "axe", "wand"],
	["sword", "whip"],
];

const draft = (
	gameVersion: string,
	key: string,
	released: boolean
): DraftEntity =>
	draftEntity({
		data: { areas: [] },
		gameVersion,
		key,
		kind: released ? "weapon" : "boss",
		name: key,
		release: { released, rule: released ? "fixture" : "hidden: fixture" },
	});

const buildOf = (gameVersion: Version, build: number): ImportBuild => ({
	entities: [
		...(BUILDS[build] ?? []).map((key) => draft(gameVersion, key, true)),
		draft(gameVersion, "unfinished_boss", false),
	],
	images: new Map([[`scene_${build}`, new Uint8Array([build])]]),
});

type Act = { op: "import"; version: Version; build: number } | { op: "read" };

type Reply =
	| { op: "import"; error?: string }
	| { op: "read"; version?: string; weapons: string[] };

interface VersionSnap {
	counts?: number;
	gameVersion: string;
	live: boolean;
	/** "key first..last" of every record of the version. */
	seen: string[];
	weapons: string[];
}

interface Snap {
	/** Versions some record is stored under. */
	stored: string[];
	versions: VersionSnap[];
}

interface State {
	candStep: Record<string, number>;
	/** The builds a version's records may come from: its last import, or the imports of its last round. */
	cands: Record<string, number[]>;
	/** The imports started in each step, for the readers of that step. */
	started: { build: number; step: number; version: string }[];
}

const DB_URL = process.env.MOCODB_TEST_DATABASE_URL ?? LOCAL_DATABASE_URL;

/*
 * One connection and one database serve every trial of this process: a
 * trial empties the collections instead of dropping the database, because
 * each drop and re-create opens new files on the server that it closes only
 * at its next checkpoint, and a few hundred trials ran it out of files.
 * tear stops the process without a last hook, so `bun run test:tear` drops
 * the run's databases (named after TEAR_DB_RUN) when it ends
 * (tear-cleanup.ts).
 */
let connected: Promise<void> | undefined;

const DB_NAME = `${TEAR_DB_PREFIX}${process.env.TEAR_DB_RUN ?? "manual"}_import_${process.pid}`;

function connectOnce(): Promise<void> {
	connected ??= (async () => {
		await mongoose.connect(DB_URL, {
			dbName: DB_NAME,
			serverSelectionTimeoutMS: 5000,
		});
		await Promise.all(
			[
				GameEntityModel,
				GameVersionModel,
				MapImageModel,
				UiArtModel,
				GameChangeModel,
			].map((model) => model.createIndexes())
		);
	})();
	return connected;
}

/** Empties every collection (the store lease too), keeping their indexes. */
async function emptyDatabase(): Promise<void> {
	const { db } = mongoose.connection;
	if (!db) {
		return;
	}
	const collections = await db
		.listCollections({}, { nameOnly: true })
		.toArray();
	await Promise.all(
		collections.map(({ name }) => db.collection(name).deleteMany({}))
	);
}

async function freshDatabase(): Promise<void> {
	await connectOnce();
	await emptyDatabase();
}

const store = host<{ ready: true }, Act, Reply, Snap>({
	act: async (_app, action) => {
		if (action.op === "read") {
			const version = await latestVersion();
			const weapons = (await listEntities("weapon", version)).map(
				(item) => item.key
			);
			return { op: "read", version, weapons: weapons.sort() };
		}
		try {
			await storeVersion(
				buildOf(action.version, action.build),
				action.version,
				`${action.version}.${action.build}`
			);
			return { op: "import" };
		} catch (error) {
			return { error: String(error), op: "import" };
		}
	},
	close: async () => {
		await emptyDatabase();
	},
	observe: async () => {
		const versions = await GameVersionModel.find({}).lean();
		const rows = await GameEntityModel.find(
			{},
			{
				firstSeenVersion: 1,
				gameVersion: 1,
				key: 1,
				kind: 1,
				lastSeenVersion: 1,
				released: 1,
			}
		).lean();
		return {
			stored: [...new Set(rows.map((row) => row.gameVersion))].sort(
				compareVersions
			),
			versions: versions
				.map((version) => {
					const mine = rows.filter(
						(row) => row.gameVersion === version.gameVersion
					);
					return {
						counts: version.releasedCounts?.weapon,
						gameVersion: version.gameVersion,
						live: version.live !== false,
						seen: mine
							.map(
								(row) =>
									`${row.kind}:${row.key} ${row.firstSeenVersion}..${row.lastSeenVersion}`
							)
							.sort(),
						weapons: mine
							.filter((row) => row.kind === "weapon" && row.released)
							.map((row) => row.key)
							.sort(),
					};
				})
				.sort((a, b) => compareVersions(a.gameVersion, b.gameVersion)),
		};
	},
	open: async () => {
		await freshDatabase();
		return { ready: true };
	},
});

const keysOf = (build: number): string[] => [...(BUILDS[build] ?? [])].sort();

const common = (lists: string[][]): string[] =>
	(lists[0] ?? []).filter((key) => lists.every((list) => list.includes(key)));

export default test<Act, State, { store: typeof store }>({
	act(w, action) {
		if (action.op === "import") {
			w.state.started.push({
				build: action.build,
				step: w.step,
				version: action.version,
			});
		}
		w.hosts.store.send(action);
	},
	check(w) {
		const { versions, stored } = w.snapshots.store;
		const live = versions
			.filter((version) => version.live)
			.map((v) => v.gameVersion);
		expect(
			stored.filter((name) => !live.includes(name)),
			"no-records-of-dead-versions"
		).toEqual([]);
		for (const version of versions.filter((item) => item.live)) {
			const cands = w.state.cands[version.gameVersion] ?? [];
			const matches = cands.some(
				(build) =>
					JSON.stringify(keysOf(build)) === JSON.stringify(version.weapons)
			);
			assert(
				matches,
				"live-version-is-one-import",
				`${version.gameVersion} holds ${version.weapons.join(", ") || "nothing"}, not the records of build ${cands.join(" or ")}`
			);
			expect(version.counts ?? 0, "counts-match-records").toEqual(
				version.weapons.length
			);
			for (const line of version.seen) {
				const [id] = line.split(" ");
				const inVersions = versions
					.filter(
						(item) =>
							item.live && item.seen.some((other) => other.startsWith(`${id} `))
					)
					.map((item) => item.gameVersion);
				const want = `${id} ${inVersions[0]}..${inVersions.at(-1)}`;
				expect(line, "first-and-last-seen").toEqual(want);
			}
		}
	},
	choices(): Choice<Act>[] {
		const imports = VERSIONS.flatMap((version) =>
			BUILDS.map((_, build) => choice<Act>({ build, op: "import", version }))
		);
		return [...imports, choice<Act>({ op: "read" }, 2)];
	},
	concurrency: 2,
	hosts: { store },
	id: "import-store",
	maxSteps: 10,
	reply(w, sent, raw) {
		const reply = raw as Reply;
		const action = sent.action as Act;
		if (reply.op === "import" && action.op === "import") {
			assert(
				!reply.error,
				"import-succeeds",
				`import of ${action.version} build ${action.build} failed: ${reply.error}`
			);
			const { version } = action;
			if (w.state.candStep[version] === sent.step) {
				w.state.cands[version]?.push(action.build);
			} else {
				w.state.cands[version] = [action.build];
				w.state.candStep[version] = sent.step;
			}
			return;
		}
		if (reply.op !== "read" || !reply.version) {
			return;
		}
		// What the version surely holds all through this step: the keys of
		// every build it may hold from before, and of every build imported now.
		const before = (w.state.cands[reply.version] ?? []).map(keysOf);
		const now = w.state.started
			.filter(
				(item) => item.step === sent.step && item.version === reply.version
			)
			.map((item) => keysOf(item.build));
		const lists = [...before, ...now];
		const sure = lists.length > 0 ? common(lists) : [];
		const missing = sure.filter((key) => !reply.weapons.includes(key));
		assert(
			missing.length === 0,
			"reads-never-miss",
			`a reader of ${reply.version} missed ${missing.join(", ")} (it saw ${reply.weapons.join(", ") || "nothing"})`
		);
	},
	state: () => ({ candStep: {}, cands: {}, started: [] }),
});

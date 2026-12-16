import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	test,
} from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
	GameChangeModel,
	GameEntityModel,
	GameVersionModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";
import type { EntityKind } from "@mocodb/game-data/kinds";

import type { ImportBuild } from "../src/import/build";
import { draftEntity } from "../src/import/entity-factory";
import {
	compareRecords,
	describeRun,
	type ImportRunRecord,
	KEPT_KEYS,
	LINE_KEYS,
	logError,
	logLine,
	type RecordBefore,
} from "../src/import/run-log";
import {
	codeVersion,
	KEPT_IMPORT_RUNS,
	lastImportRuns,
	withImportLog,
} from "../src/import/run-log-store";
import { storeVersion } from "../src/import/store";
import { tempDir } from "./helpers";

/* Made-up records; the runs go to a throwaway database. */

interface Made {
	art?: string;
	damage?: number;
	key: string;
	kind?: EntityKind;
	released?: boolean;
}

const build = (gameVersion: string, records: Made[]): ImportBuild => ({
	entities: records.map(
		({ art, damage = 1, key, kind = "weapon", released = true }) => ({
			...draftEntity({
				data: { areas: [] },
				gameVersion,
				key,
				kind,
				name: key,
				release: { released, rule: released ? "fixture" : "hidden: fixture" },
				stats: [{ label: "Damage", source: "weapons.Damage", value: damage }],
			}),
			...(art && {
				art: { icon: { files: { "96": art }, height: 8, width: 8 } },
			}),
		})
	),
	images: new Map(),
});

const BEFORE: Made[] = [
	{ key: "same" },
	{ damage: 1, key: "stronger" },
	{ art: "old.webp", key: "repainted" },
	{ key: "pulled" },
	{ key: "gone" },
	{ key: "secret", released: false },
	{ key: "secret_gone", released: false },
	{ key: "harbour", kind: "area" },
];
const AFTER: Made[] = [
	{ key: "same" },
	{ damage: 2, key: "stronger" },
	{ art: "new.webp", key: "repainted" },
	{ key: "pulled", released: false },
	{ key: "secret" },
	{ key: "brand_new" },
	{ key: "unfinished", kind: "boss", released: false },
	{ key: "harbour", kind: "rift" },
];

const run = (over: Partial<ImportRunRecord> = {}): ImportRunRecord => ({
	endedAt: new Date("2026-12-16T07:00:42Z"),
	gameVersion: "1.1.0",
	result: "imported",
	startedAt: new Date("2026-12-16T07:00:00Z"),
	tool: "import.ts",
	...over,
});

describe("what one import changed", () => {
	const changes = compareRecords(
		build("1.0.0", BEFORE).entities as RecordBefore[],
		build("1.1.0", AFTER).entities
	);

	test("each record lands in the one list that says what happened to it", () => {
		expect(changes.added.keys).toEqual(["weapon:brand_new", "weapon:secret"]);
		expect(changes.added.counts).toEqual({ weapon: 2 });
		expect(changes.artChanged.keys).toEqual(["weapon:repainted"]);
		expect(changes.hidden.keys).toEqual(["weapon:pulled"]);
		expect(changes.newHidden.keys).toEqual(["boss:unfinished"]);
		/* A hidden record that leaves the data was never on the site. */
		expect(changes.removed.keys).toEqual(["weapon:gone"]);
	});

	test("a scene that changed its kind is not new and not removed", () => {
		expect(changes.changed.keys).toEqual(["weapon:stronger"]);
		expect(JSON.stringify(changes)).not.toContain("harbour");
	});

	test("long lists keep their full count and a capped number of keys", () => {
		const many = Array.from({ length: KEPT_KEYS + 7 }, (_, i) => ({
			key: `w${i}`,
		}));
		const { added } = compareRecords([], build("1.0.0", many).entities);
		expect(added.total).toBe(KEPT_KEYS + 7);
		expect(added.counts).toEqual({ weapon: KEPT_KEYS + 7 });
		expect(added.keys).toHaveLength(KEPT_KEYS);
		const logged = run({ changes: { ...changes, added } });
		expect(JSON.parse(logLine(logged)).changes.added).toMatchObject({
			keys: added.keys.slice(0, LINE_KEYS),
			total: KEPT_KEYS + 7,
		});
		expect(describeRun(logged)).toContain(
			`and ${KEPT_KEYS + 7 - LINE_KEYS} more`
		);
	});

	test("the log line is one line of JSON and the text names each list", () => {
		const logged = run({
			changes,
			commit: "67328b1",
			comparedWith: "1.0.0",
		});
		const line = logLine(logged);
		expect(line).not.toContain("\n");
		expect(JSON.parse(line)).toMatchObject({
			commit: "67328b1",
			gameVersion: "1.1.0",
			kind: "data-import",
			result: "imported",
			startedAt: "2026-12-16T07:00:00.000Z",
			ts: "2026-12-16T07:00:42.000Z",
		});
		expect(describeRun(logged).split("\n").slice(0, 2)).toEqual([
			"2026-12-16T07:00:00.000Z | 1.1.0 imported | 42 s | import.ts | 67328b1 | against 1.0.0",
			"  added 2 (weapon 2): weapon:brand_new, weapon:secret",
		]);
	});

	test("an error never carries a database login", () => {
		expect(
			logError(new Error("no mongodb://user:pass@mongo:27017/mocodb\nstack"))
		).toBe("no mongodb://***@mongo:27017/mocodb");
		expect(logError("x".repeat(2000))).toHaveLength(500);
	});

	test("the code version is a sane commit and the image's build id, or nothing", () => {
		const file = join(tempDir(), "BUILD_ID");
		expect(codeVersion({}, pathToFileURL(file))).toEqual({});
		writeFileSync(file, "abc123\n");
		expect(
			codeVersion({ MOCODB_COMMIT: "67328b1" }, pathToFileURL(file))
		).toEqual({ build: "abc123", commit: "67328b1" });
		expect(
			codeVersion({ MOCODB_COMMIT: "$(whoami)" }, pathToFileURL(file)).commit
		).toBeUndefined();
	});
});

describe("the run log in the database", () => {
	let database: TestDatabase | undefined;
	let lines: string[] = [];

	const importing = (gameVersion: string, records: Made[], fail?: string) =>
		withImportLog(
			{ gameVersion, tool: "import.ts", write: (line) => lines.push(line) },
			async (log) => {
				const built = build(gameVersion, records);
				await log.compare({ build: built, contentVersion: `${gameVersion}.1` });
				if (fail) {
					throw new Error(fail);
				}
				return await storeVersion(built, gameVersion, `${gameVersion}.1`);
			}
		);

	beforeAll(async () => {
		database = await connectTestDatabase("import_log");
		await Promise.all(
			[GameChangeModel, GameEntityModel, GameVersionModel].map((m) => m.init())
		);
	});
	beforeEach(() => {
		lines = [];
	});
	afterAll(async () => {
		await database?.close();
	});

	test("a first import adds everything it shows, with nothing to compare", async () => {
		await importing("1.0.0", BEFORE);
		const [last] = await lastImportRuns(5);
		expect(last).toMatchObject({
			contentVersion: "1.0.0.1",
			gameVersion: "1.0.0",
			releasedCounts: { area: 1, weapon: 5 },
			result: "imported",
		});
		expect(last?.comparedWith).toBeUndefined();
		expect(last?.changes?.added.total).toBe(6);
		expect(last?.endedAt).toBeInstanceOf(Date);
		expect(lines).toHaveLength(1);
	});

	test("the next version compares with the one below it", async () => {
		await importing("1.1.0", AFTER);
		const [last] = await lastImportRuns(1);
		expect(last?.comparedWith).toBe("1.0.0");
		expect(last?.changes?.added.keys).toEqual([
			"weapon:brand_new",
			"weapon:secret",
		]);
		/* Read back from the database, untouched pictures are still the same. */
		expect(last?.changes?.artChanged.keys).toEqual(["weapon:repainted"]);
	});

	test("importing the same version again changes nothing", async () => {
		await importing("1.1.0", AFTER);
		const [last] = await lastImportRuns(1);
		expect(last?.comparedWith).toBe("1.1.0");
		for (const list of Object.values(last?.changes ?? {})) {
			expect(list.total).toBe(0);
		}
	});

	test("an older version filled in later compares below itself, not with the newest", async () => {
		await importing("0.9.0", [{ key: "same" }]);
		const [last] = await lastImportRuns(1);
		expect(last?.comparedWith).toBeUndefined();
		expect(last?.changes?.added.total).toBe(1);
	});

	test("a failed import is logged with its error and still fails", async () => {
		await expect(importing("1.2.0", AFTER, "disk full")).rejects.toThrow(
			"disk full"
		);
		const [last] = await lastImportRuns(1);
		expect(last).toMatchObject({
			error: "disk full",
			gameVersion: "1.2.0",
			result: "failed",
		});
		expect(JSON.parse(lines[0] ?? "").result).toBe("failed");
	});

	test("only the last runs are kept", async () => {
		const collection = GameVersionModel.db.db?.collection("import_runs");
		await collection?.insertMany(
			Array.from({ length: KEPT_IMPORT_RUNS }, (_, i) => ({
				...run({ startedAt: new Date(i) }),
			}))
		);
		await importing("1.1.0", AFTER);
		expect(await collection?.countDocuments()).toBe(KEPT_IMPORT_RUNS);
		expect((await lastImportRuns(1))[0]?.gameVersion).toBe("1.1.0");
	});
});

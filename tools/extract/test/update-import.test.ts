import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";

import { latestVersion } from "@mocodb/db/game-queries";
import {
	GameEntityModel,
	GameVersionModel,
	MapImageModel,
	UiArtModel,
} from "@mocodb/db/models/game.model";
import { connectTestDatabase, type TestDatabase } from "@mocodb/db/testing";

import { HOLD_RULE } from "../src/import/hold";
import { type ImportStepOptions, importStep } from "../src/update/import-step";
import { StepRecorder } from "../src/update/measure";
import { resultOf } from "../src/update/outcome";
import { tempDir } from "./helpers";
import { writeGame } from "./update-fixtures";

/* The import half of the update job against a throwaway database. */

let database: TestDatabase | undefined;
const artDir = tempDir();
const WEAPONS = ["Sword", "Bow", "Staff", "Axe", "Lance"];

const options = (over: Partial<ImportStepOptions> = {}): ImportStepOptions => ({
	accept: [],
	artDir,
	dryRun: false,
	force: false,
	hold: false,
	steps: new StepRecorder(),
	...over,
});

const failureOf = async (promise: Promise<unknown>) => {
	try {
		await promise;
	} catch (error) {
		return { message: (error as Error).message, result: resultOf(error) };
	}
	throw new Error("did not fail");
};

beforeAll(async () => {
	database = await connectTestDatabase("update_import");
	await Promise.all(
		[GameEntityModel, GameVersionModel, MapImageModel, UiArtModel].map((m) =>
			m.init()
		)
	);
});

afterAll(async () => {
	await database?.close();
});

describe("import step", () => {
	test("imports the first version with its art and lists what became visible", async () => {
		const steps = new StepRecorder();
		const result = await importStep(
			writeGame("1.0.0", WEAPONS),
			options({ steps })
		);
		expect(result.result).toBe("imported");
		expect(result.newlyVisible?.map((item) => item.name)).toEqual([
			"Axe",
			"Bow",
			"Lance",
			"Staff",
			"Sword",
		]);
		expect(result.diff).toEqual({ added: 5, changed: 0, removed: 0 });
		expect(await latestVersion()).toBe("1.0.0");
		expect(readdirSync(artDir)).toHaveLength(10);
		expect(steps.steps.map((step) => step.name)).toEqual([
			"compare",
			"build",
			"import",
		]);
	});

	test("a second run on the same data writes nothing", async () => {
		const before = await GameVersionModel.findOne({
			gameVersion: "1.0.0",
		}).lean();
		const result = await importStep(writeGame("1.0.0", WEAPONS), options());
		expect(result.result).toBe("identical");
		const after = await GameVersionModel.findOne({
			gameVersion: "1.0.0",
		}).lean();
		expect(after?.importedAt).toEqual(before?.importedAt);
	});

	test("the same version with other content needs --force", async () => {
		const changed = writeGame("1.0.0", WEAPONS, { reworded: ["Bow"] });
		expect(await failureOf(importStep(changed, options()))).toMatchObject({
			message: expect.stringContaining("--force"),
			result: "failed",
		});
		const forced = await importStep(changed, options({ force: true }));
		expect(forced.result).toBe("imported");
		expect(forced.diff).toEqual({ added: 0, changed: 1, removed: 0 });
	});

	test("a newer version is diffed against the live one", async () => {
		const result = await importStep(
			writeGame("1.1.0", [...WEAPONS, "Hammer"], { reworded: ["Bow", "Axe"] }),
			options()
		);
		expect(result.result).toBe("imported");
		expect(result.liveVersion).toBe("1.0.0");
		expect(result.diff).toEqual({ added: 1, changed: 1, removed: 0 });
		expect(result.newlyVisible).toEqual([
			{ kind: "weapon", name: "Hammer", slug: "hammer" },
		]);
		expect(await latestVersion()).toBe("1.1.0");
	});

	test("an older version than the live one needs --force", async () => {
		expect(
			(await failureOf(importStep(writeGame("0.9.0", WEAPONS), options())))
				.message
		).toContain("older than the live 1.1.0");
	});
});

describe("brakes", () => {
	const all = [...WEAPONS, "Hammer"];

	test("a kind that shrinks below 70% trips record-drop and publishes nothing", async () => {
		const result = await importStep(
			writeGame("1.2.0", ["Sword", "Bow"]),
			options()
		);
		expect(result.result).toBe("brake-tripped");
		expect(result.brakes.map((brake) => brake.name)).toContain("record-drop");
		expect(await GameVersionModel.exists({ gameVersion: "1.2.0" })).toBeNull();
		expect(await latestVersion()).toBe("1.1.0");
	});

	test("a person can accept a named brake", async () => {
		const result = await importStep(
			writeGame("1.2.0", ["Sword", "Bow"]),
			options({ accept: ["record-drop", "art-drop"], dryRun: true })
		);
		expect(result.result).toBe("would-import");
		expect(result.brakes.every((brake) => brake.accepted)).toBe(true);
		expect(await GameVersionModel.exists({ gameVersion: "1.2.0" })).toBeNull();
	});

	test("a missing required table trips before anything is built", async () => {
		const result = await importStep(
			writeGame("1.2.0", all, { withoutGear: true }),
			options()
		);
		expect(result.result).toBe("brake-tripped");
		expect(result.brakes).toEqual([
			{
				accepted: false,
				message: "required tables missing: csv_logic/gear",
				name: "missing-table",
			},
		]);
	});

	test("missing art and more unreadable files trip their brakes", async () => {
		const noArt = await importStep(
			writeGame("1.2.0", all, { noArt: true }),
			options()
		);
		expect(noArt.brakes.map((brake) => brake.name)).toEqual(["art-drop"]);
		const broken = await importStep(
			writeGame("1.2.0", all, { unreadable: 6 }),
			options()
		);
		expect(broken.brakes.map((brake) => brake.name)).toEqual([
			"unreadable-growth",
		]);
	});
});

describe("hold mode", () => {
	test("a record that is new to the live version stays hidden", async () => {
		const result = await importStep(
			writeGame("1.3.0", [...WEAPONS, "Hammer", "Whip"]),
			options({ hold: true })
		);
		expect(result.result).toBe("imported");
		expect(result.newlyVisible).toEqual([]);
		const whip = await GameEntityModel.findOne({
			gameVersion: "1.3.0",
			key: "Whip",
		}).lean();
		expect(whip?.released).toBe(false);
		expect(whip?.releaseRule).toBe(HOLD_RULE);
	});
});

describe("an import killed in the middle", () => {
	test("leaves the previous version served, and the next run completes", async () => {
		const dir = writeGame("1.4.0", [...WEAPONS, "Hammer", "Whip"]);
		const killed = await failureOf(
			importStep(
				dir,
				options({
					hooks: {
						afterBatch: () => {
							throw new Error("killed by the test");
						},
					},
				})
			)
		);
		expect(killed.message).toBe("killed by the test");
		expect(await latestVersion()).toBe("1.3.0");
		expect(
			(await GameVersionModel.findOne({ gameVersion: "1.4.0" }).lean())?.live
		).toBe(false);
		const again = await importStep(dir, options());
		expect(again.result).toBe("imported");
		expect(await latestVersion()).toBe("1.4.0");
		expect(again.newlyVisible?.map((item) => item.name)).toEqual(["Whip"]);
	});
});

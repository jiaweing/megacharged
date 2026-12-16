import { describe, expect, test } from "bun:test";

import type { EntityKind } from "@mocodb/game-data/kinds";

import { draftEntity } from "../src/import/entity-factory";
import { HOLD_RULE, holdNewRecords, keepHeldRecords } from "../src/import/hold";
import {
	type BrakeInput,
	brakeNotes,
	evaluateBrakes,
	trippedBrakes,
} from "../src/update/brakes";
import { compareWithLive } from "../src/update/compare";

/* The brakes, hold mode and the live comparison as pure functions. */

const live = {
	counts: { boss: 4, weapon: 10 },
	pictures: 100,
	releasedCounts: { boss: 2, weapon: 8 },
	unreadable: 1,
};
const healthy: BrakeInput = {
	counts: { boss: 4, weapon: 11 },
	hasArtManifest: true,
	live,
	missingTables: [],
	pictures: 99,
	releasedCounts: { boss: 2, weapon: 8 },
	unreadable: 3,
};

describe("brakes", () => {
	test("a healthy build trips nothing", () => {
		expect(evaluateBrakes(healthy, [])).toEqual([]);
	});

	test("records or released records below 70% trip record-drop", () => {
		const [brake] = evaluateBrakes(
			{ ...healthy, releasedCounts: { boss: 1, weapon: 8 } },
			[]
		);
		expect(brake?.name).toBe("record-drop");
		expect(brake?.message).toContain("released boss: 1 (live 2)");
		/* Exactly 70% passes. */
		expect(
			evaluateBrakes({ ...healthy, counts: { boss: 4, weapon: 7 } }, [])
		).toEqual([]);
	});

	test("more than 5 new unreadable files trip unreadable-growth", () => {
		expect(evaluateBrakes({ ...healthy, unreadable: 6 }, [])).toEqual([]);
		expect(evaluateBrakes({ ...healthy, unreadable: 7 }, [])[0]?.name).toBe(
			"unreadable-growth"
		);
	});

	test("no art manifest or too few pictures trip art-drop", () => {
		expect(
			evaluateBrakes({ ...healthy, hasArtManifest: false }, [])[0]?.message
		).toContain("no art manifest");
		expect(evaluateBrakes({ ...healthy, pictures: 69 }, [])[0]?.name).toBe(
			"art-drop"
		);
	});

	test("a missing table trips missing-table", () => {
		expect(
			evaluateBrakes({ ...healthy, missingTables: ["csv_logic/gear"] }, [])[0]
		).toEqual({
			accepted: false,
			message: "required tables missing: csv_logic/gear",
			name: "missing-table",
		});
	});

	test("the first import has nothing to shrink from", () => {
		const first = { ...healthy, live: undefined, pictures: 0 };
		expect(evaluateBrakes(first, [])).toEqual([]);
	});

	test("a brake without its figures is skipped and named in the notes", () => {
		const noBaseline = { ...healthy, live: { ...live, unreadable: undefined } };
		expect(evaluateBrakes({ ...noBaseline, unreadable: 50 }, [])).toEqual([]);
		expect(brakeNotes(noBaseline)).toEqual([
			"unreadable-growth not checked: the live version has no unreadable file count (no baseline)",
		]);
		expect(brakeNotes(healthy)).toEqual([]);
	});

	test("an accepted brake is listed but does not stop the run", () => {
		const brakes = evaluateBrakes({ ...healthy, pictures: 1, unreadable: 50 }, [
			"art-drop",
		]);
		expect(brakes.map((b) => [b.name, b.accepted])).toEqual([
			["unreadable-growth", false],
			["art-drop", true],
		]);
		expect(trippedBrakes(brakes).map((b) => b.name)).toEqual([
			"unreadable-growth",
		]);
	});
});

const draft = (kind: EntityKind, key: string, released = true) =>
	draftEntity({
		data: { areas: [] },
		gameVersion: "2.0.0",
		key,
		kind,
		name: key,
		release: { released, rule: released ? "fixture" : "hidden: fixture" },
	});
const weapon = (key: string, released = true) => draft("weapon", key, released);

describe("hold mode", () => {
	test("hides released records that are new to the live version", () => {
		const entities = [weapon("old"), weapon("fresh"), weapon("listed")];
		const held = holdNewRecords(
			entities,
			new Set(["weapon:old"]),
			(_kind, key) => key === "listed"
		);
		expect(held).toBe(1);
		expect(entities.map((e) => [e.key, e.released])).toEqual([
			["old", true],
			["fresh", false],
			["listed", true],
		]);
		expect(entities.find((e) => e.key === "fresh")?.releaseRule).toBe(
			HOLD_RULE
		);
	});

	test("a scene that moved from rift to dojo is not new", () => {
		const moved = draft("dojo", "W00_DG_DOJO_ZAPPER1");
		const held = holdNewRecords(
			[moved],
			new Set(["scene:W00_DG_DOJO_ZAPPER1"]),
			() => false
		);
		expect(held).toBe(0);
		expect(moved.released).toBe(true);
	});

	test("a held record stays held until the allowlist names it", () => {
		const entities = [weapon("held"), weapon("listed"), weapon("fresh")];
		const kept = keepHeldRecords(
			entities,
			new Set(["weapon:held", "weapon:listed"]),
			(_kind, key) => key === "listed"
		);
		expect(kept).toBe(1);
		expect(entities.map((e) => [e.key, e.released])).toEqual([
			["held", false],
			["listed", true],
			["fresh", true],
		]);
		expect(entities[0]?.releaseRule).toBe(HOLD_RULE);
	});

	test("never releases anything", () => {
		const hidden = weapon("hidden", false);
		holdNewRecords([hidden], new Set(), () => true);
		expect(hidden.released).toBe(false);
		expect(hidden.releaseRule).toBe("hidden: fixture");
	});
});

describe("live comparison", () => {
	const record = (contentHash: string, released = true) => ({
		contentHash,
		kind: "weapon" as const,
		name: "x",
		released,
		slug: "x",
	});

	test("a scene that moved from rift to dojo counts as changed, not added and removed", () => {
		const result = compareWithLive(
			[draft("dojo", "W00_SOLO_DG01")],
			new Map([
				["scene:W00_SOLO_DG01", { ...record("before"), kind: "rift" as const }],
			])
		);
		expect(result.diff).toEqual({ added: 0, changed: 1, removed: 0 });
		expect(result.newlyVisible).toEqual([]);
	});

	test("counts added, changed and removed released records", () => {
		const old = weapon("old");
		const changed = weapon("changed");
		const fresh = weapon("fresh");
		const shown = weapon("now-shown");
		const result = compareWithLive(
			[old, changed, fresh, shown],
			new Map([
				["weapon:old", record(old.contentHash)],
				["weapon:changed", record("before")],
				["weapon:gone", record("gone")],
				["weapon:now-shown", record(shown.contentHash, false)],
			])
		);
		expect(result.diff).toEqual({ added: 2, changed: 1, removed: 1 });
		expect(result.newlyVisible.map((item) => item.slug)).toEqual([
			"fresh",
			"now-shown",
		]);
	});
});

import { describe, expect, test } from "bun:test";

import { modelOf } from "../src/import/art-links";
import { playerGearKind } from "../src/import/gear";
import type { ModelEntry, ModelManifest } from "../src/models/manifest";
import {
	GEAR_TURNS,
	gearModelPrefab,
	SKIPPED_GEAR_PREFABS,
} from "../src/models/wanted";
import { draftRecords } from "./art-link-fixtures";

/* 3D models of player gear: which rows want one, and how records get it. */

const entry = (file: string, animated = false): ModelEntry => ({
	animated,
	bytes: 10,
	file,
	from: [],
	graphTextures: 0,
	size: [1, 1, 1],
	textures: 1,
	triangles: 12,
});

const SWORD_FILE = "aaaaaaaaaaaaaaaaaaaa.glb";
const GRUB_FILE = "bbbbbbbbbbbbbbbbbbbb.glb";

const manifest = (gear?: Record<string, string>): ModelManifest => ({
	characters: { GrubElite: "grub" },
	createdAt: "",
	failures: [],
	gameVersion: "1.0.0",
	...(gear ? { gear } : {}),
	models: { grub: entry(GRUB_FILE, true), sword: entry(SWORD_FILE) },
	tools: {},
	unresolved: [],
});

const record = (key: string) => {
	const found = draftRecords().find((entity) => entity.key === key);
	if (!found) {
		throw new Error(`no fixture record ${key}`);
	}
	return found;
};

describe("playerGearKind", () => {
	test("maps the player gear types to their record kinds", () => {
		expect(playerGearKind({ ForPlayer: true, Type: "Weapon" })).toBe("weapon");
		expect(playerGearKind({ ForPlayer: true, Type: "Skill" })).toBe("gadget");
		expect(playerGearKind({ ForPlayer: true, Type: "Passive" })).toBe(
			"passive"
		);
		expect(playerGearKind({ ForPlayer: true, Type: "PowerGem" })).toBe(
			"upgradeCore"
		);
	});

	test("leaves out gear that is not for players or of no record kind", () => {
		expect(playerGearKind({ Type: "Weapon" })).toBeUndefined();
		expect(playerGearKind({ ForPlayer: true, Type: "Emote" })).toBeUndefined();
		expect(playerGearKind({ ForPlayer: true, Type: "Mount" })).toBeUndefined();
	});
});

describe("modelOf", () => {
	test("gives gear the model of its gear.csv row", () => {
		expect(modelOf(manifest({ Sword: "sword" }), record("Sword"))).toEqual({
			animated: false,
			bytes: 10,
			file: SWORD_FILE,
		});
	});

	test("gives gear without a converted model none", () => {
		const models = manifest({ Sword: "sword" });
		expect(modelOf(models, record("Shield"))).toBeUndefined();
		expect(
			modelOf(manifest({ Shield: "missing" }), record("Shield"))
		).toBeUndefined();
	});

	test("reads a manifest written before gear had models", () => {
		expect(modelOf(manifest(), record("Sword"))).toBeUndefined();
		expect(modelOf(manifest(), record("Grub"))?.file).toBe(GRUB_FILE);
	});

	test("links a gear name only to gear, never to a character", () => {
		const models = manifest({ GrubElite: "sword" });
		expect(modelOf(models, record("Grub"))?.file).toBe(GRUB_FILE);
		expect(modelOf(models, record("w01_meadow"))).toBeUndefined();
	});
});

describe("gearModelPrefab", () => {
	const row = (Type: string, GraphicsAsset: string, ForPlayer = true) => ({
		ForPlayer,
		GraphicsAsset,
		Type,
	});

	test("player weapons and gadgets get their prefab", () => {
		expect(gearModelPrefab(row("Weapon", "sc3d/pf_sword"))).toBe(
			"sc3d/pf_sword"
		);
		expect(gearModelPrefab(row("Skill", "sc3d/pf_turret"))).toBe(
			"sc3d/pf_turret"
		);
	});

	test("enemy gear and rows without a prefab get none", () => {
		expect(
			gearModelPrefab(row("Weapon", "sc3d/pf_sword", false))
		).toBeUndefined();
		expect(gearModelPrefab(row("Weapon", ""))).toBeUndefined();
	});

	test("skipped prefabs get none, each with a reason", () => {
		for (const [stem, reason] of Object.entries(SKIPPED_GEAR_PREFABS)) {
			expect(reason.length).toBeGreaterThan(0);
			expect(gearModelPrefab(row("Skill", `sc3d/pf_${stem}`))).toBeUndefined();
		}
	});

	test("the Boombox and Revitalizing Mist get their model; the stand-in sticker does not", () => {
		expect(gearModelPrefab(row("Skill", "sc3d/pf_boombox"))).toBe(
			"sc3d/pf_boombox"
		);
		expect(gearModelPrefab(row("Skill", "sc3d/pf_single_heal"))).toBe(
			"sc3d/pf_single_heal"
		);
		expect(
			gearModelPrefab(row("Skill", "sc3d/pf_really_cool_sticker"))
		).toBeUndefined();
	});
});

describe("GEAR_TURNS", () => {
	test("turns only gear that gets a model, by whole quarter turns", () => {
		for (const [stem, turn] of Object.entries(GEAR_TURNS)) {
			expect(Number.isInteger(turn) && turn !== 0).toBe(true);
			expect(Math.abs(turn)).toBeLessThan(4);
			expect(Object.hasOwn(SKIPPED_GEAR_PREFABS, stem)).toBe(false);
		}
	});
});

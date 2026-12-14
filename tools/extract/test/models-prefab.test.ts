import { Database } from "bun:sqlite";
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { idKind, plainId, readAssetIds } from "../src/models/asset-ids";
import { readGraph } from "../src/models/graph";
import { ALL_MATERIALS, readPrefab } from "../src/models/prefab";
import { modelFiles } from "../src/models/resolve";
import { prefabVariant } from "../src/models/variant";
import { fixture } from "./helpers";

/*
 * Base colour (cause B of the model colours work). The step paired texture
 * graph outputs with rig textures by picture and gave output 0 to the first
 * material with a diffuse texture, and found the rig and one graph by name.
 * The prefab says exactly which graph output goes in which slot of which
 * material, and which rig it draws, by asset id. Fixtures are real 14.4.0
 * files: six prefabs, Bone Smasher's texture graph and the asset list rows
 * of the rigs and graphs they name.
 */

const EXTENSION = /\.\w+$/;
const dir = (name: string) => fixture(`models-14.4.0/${name}`);
const bytes = (name: string) => new Uint8Array(readFileSync(dir(name)));

interface Row {
	assetFilename: string;
	assetType: string;
	uuid: string;
}
const ROWS = JSON.parse(readFileSync(dir("asset-ids.json"), "utf8")) as Row[];

/** An assets.scdb with the fixture rows, in the game's table layout. */
function assetList(rows: Row[] = ROWS): Uint8Array {
	const db = new Database(":memory:");
	db.run(
		"CREATE TABLE meta(path TEXT PRIMARY KEY, assetType TEXT, shortid INTEGER, assetFilename TEXT, uuid TEXT, tags TEXT, data BLOB, format INTEGER, isbundle INTEGER, parent TEXT, globalid INTEGER) STRICT"
	);
	const insert = db.prepare(
		"INSERT INTO meta(path, assetType, assetFilename, uuid) VALUES (?, ?, ?, ?)"
	);
	for (const row of rows) {
		insert.run(
			row.assetFilename.replace(EXTENSION, ""),
			row.assetType,
			row.assetFilename,
			row.uuid
		);
	}
	const out = db.serialize();
	db.close();
	return out;
}

const ids = readAssetIds(assetList());
const id = (path: string): string =>
	plainId(ROWS.find((row) => row.assetFilename === path)?.uuid ?? "") ?? "";
const GUARDIAN_GRAPH =
	"target_texture_graph/texture_graph/monsters/dragonlings/tg_dragonling_dungeonbossmelee_guardian.tgbin";
const graphs: Record<string, string> = {
	[GUARDIAN_GRAPH]: "tg_dragonling_dungeonbossmelee_guardian.tgbin",
};
const outputsOf = (graph: string) => readGraph(bytes(graphs[graph] as string));

describe("asset list", () => {
	test("rigs and texture graphs by id, from the game's table", () => {
		expect(ids.size).toBe(ROWS.length);
		expect(ids.get(id("sc3d/beetle_spiritboss_chaos_rig.glb"))).toEqual({
			path: "sc3d/beetle_spiritboss_chaos_rig.glb",
			type: "SCW",
		});
		expect(idKind(ids)(id(GUARDIAN_GRAPH))).toBe("graph");
		expect(idKind(ids)(id("sc3d/beetle_vault_rig.glb"))).toBe("rig");
		expect(idKind(ids)("00".repeat(16))).toBeUndefined();
	});

	test("a row whose file name does not read is left out", () => {
		const odd = readAssetIds(
			assetList([
				...ROWS,
				{
					assetFilename: "../outside.glb",
					assetType: "SCW",
					uuid: "ec79f249-0000-0000-0000-000000000001",
				},
				{
					assetFilename: "sc3d/x(2).glb",
					assetType: "SCW",
					uuid: "ec79f249-0000-0000-0000-000000000002",
				},
			])
		);
		expect(odd.size).toBe(ROWS.length);
	});

	test("a meta that is not a plain table is refused", () => {
		const db = new Database(":memory:");
		db.run("CREATE TABLE other(assetFilename TEXT, assetType TEXT, uuid TEXT)");
		db.run("CREATE VIEW meta AS SELECT * FROM other");
		const list = db.serialize();
		db.close();
		expect(() => readAssetIds(list)).toThrow("has no table meta");
	});
});

describe("prefab", () => {
	const kindOf = idKind(ids);

	test("Bone Smasher: the rig by id, and which graph output fills which slot", () => {
		const prefab = readPrefab(
			bytes("pf_dragonling_dungeonbossmelee_guardian.scene_bin"),
			kindOf
		);
		expect(ids.get(prefab.rig ?? "")?.path).toBe(
			"sc3d/dragonling_dungeonbossmelee_guardian_rig.glb"
		);
		expect(prefab.materials.map((m) => m.names)).toEqual([
			["glsl_body"],
			["glsl_props", "GLSLShader1"],
		]);
		const variant = prefabVariant(prefab, ids, outputsOf);
		const names = variant.blocks.map((block) =>
			Object.fromEntries(
				Object.entries(block.slots).map(([slot, s]) => [slot, s.output.name])
			)
		);
		// The tinted body base colour (texture0) and the tinted glow (texture2)
		// go to the body, the props' base colour (texture1) to the props; the
		// weapon keeps its own texture. c80b365 gave texture0 to glsl_weapon.
		expect(names).toEqual([
			{ diffuseTex2D: "texture0", emissionTex2D: "texture2" },
			{ diffuseTex2D: "texture1" },
		]);
		expect(variant.graphs).toEqual([GUARDIAN_GRAPH]);
	});

	test("Alarm Bell: two blocks, the beetle's from a second graph", () => {
		const prefab = readPrefab(bytes("pf_beetle_vault_base.scene_bin"), kindOf);
		expect(ids.get(prefab.rig ?? "")?.path).toBe("sc3d/beetle_vault_rig.glb");
		expect(
			prefab.materials.map((m) => [
				m.names,
				m.graphs.map((g) => ids.get(g)?.path.split("/").at(-1)),
				Object.keys(m.slots),
			])
		).toEqual([
			[
				["Vault_mat", "Vault_mat1"],
				["tg_beetle_vault_base.tgbin"],
				["diffuseTex2D"],
			],
			[
				["glsl_main"],
				["tg_beetle_weakmelee_small.tgbin"],
				["diffuseTex2D", "emissionTex2D"],
			],
		]);
	});

	test("Chaos Corrupt Spirit draws the beetle_spiritboss_chaos rig, not the one its name finds", () => {
		const prefab = readPrefab(
			bytes("pf_dragonling_spiritboss_chaos.scene_bin"),
			kindOf
		);
		const rig = ids.get(prefab.rig ?? "")?.path;
		expect(rig).toBe("sc3d/beetle_spiritboss_chaos_rig.glb");
		const has = (path: string) =>
			[
				"sc3d/beetle_spiritboss_chaos_rig.glb",
				"sc3d/beetle_spiritboss_chaos_rig_highres.glb",
				"sc3d/dragonling_spiritboss_rig_highres.glb",
				"sc3d/dragonling_spiritboss_idle_a.glb",
			].includes(path);
		expect(modelFiles("sc3d/pf_dragonling_spiritboss_chaos", has, rig)).toEqual(
			{
				idle: "sc3d/dragonling_spiritboss_idle_a.glb",
				model: "beetle_spiritboss_chaos",
				prefab: "dragonling_spiritboss_chaos",
				rig: "sc3d/beetle_spiritboss_chaos_rig_highres.glb",
			}
		);
		expect(prefab.materials[0]?.names).toEqual(["glsl_slimeBack"]);
	});

	test("Chaos Smasher's prefab has a rig and no material block", () => {
		const prefab = readPrefab(
			bytes("pf_dragonling_dungeonbossmelee_chaos.scene_bin"),
			kindOf
		);
		expect(ids.get(prefab.rig ?? "")?.path).toBe(
			"sc3d/dragonling_dungeonbossmelee_chaos_rig.glb"
		);
		expect(prefab.materials).toEqual([]);
	});

	test("the Pyro prefabs name their rig after a two byte field (BA 2E D3 03)", () => {
		const flamer = readPrefab(bytes("pf_flamethrower.scene_bin"), kindOf);
		const flamerRig = ids.get(flamer.rig ?? "")?.path;
		expect(flamerRig).toBe("sc3d/flamethrower_geo_rig.glb");
		expect(flamer.materials).toEqual([]);
		const flamerFiles = [
			"sc3d/flamethrower_geo_rig.glb",
			"sc3d/flamethrower_geo_rig_highres.glb",
		];
		expect(
			modelFiles(
				"sc3d/pf_flamethrower",
				(path) => flamerFiles.includes(path),
				flamerRig
			)?.rig
		).toBe("sc3d/flamethrower_geo_rig_highres.glb");

		const sparky = readPrefab(
			bytes("pf_w0016_sparky_weapon_epic_01_a.scene_bin"),
			kindOf
		);
		expect(ids.get(sparky.rig ?? "")?.path).toBe(
			"sc3d/w0016_sparky_weapon_epic_01.glb"
		);
		expect(sparky.materials.map((m) => m.names)).toEqual([
			["sparky_passive_mat"],
			["sparky_aggressive_mat"],
		]);
	});

	test("a rig id behind any other field is not taken", () => {
		const whole = bytes("pf_flamethrower.scene_bin");
		const odd = whole.slice();
		// D3 03 becomes 53 03: no top bit on the first byte, so no field.
		odd[0x60] = 0x53;
		expect(readPrefab(odd, kindOf).rig).toBeUndefined();
	});

	test("a chaos rig with no clips of its own plays its base model's idle", () => {
		const has = (path: string) =>
			[
				"sc3d/dragonling_dungeonbossmelee_chaos_rig.glb",
				"sc3d/dragonling_dungeonbossmelee_chaos_rig_highres.glb",
				"sc3d/dragonling_dungeonbossmelee_rig_highres.glb",
				"sc3d/dragonling_dungeonbossmelee_idle_a.glb",
				"sc3d/dragonling_bossmage_idle_a.glb",
			].includes(path);
		expect(
			modelFiles(
				"sc3d/pf_dragonling_dungeonbossmelee_chaos",
				has,
				"sc3d/dragonling_dungeonbossmelee_chaos_rig.glb"
			)
		).toEqual({
			idle: "sc3d/dragonling_dungeonbossmelee_idle_a.glb",
			model: "dragonling_dungeonbossmelee_chaos",
			prefab: "dragonling_dungeonbossmelee_chaos",
			rig: "sc3d/dragonling_dungeonbossmelee_chaos_rig_highres.glb",
		});
		// Another monster's clip is never borrowed.
		const other = (path: string) =>
			[
				"sc3d/dragonling_strongjumper_chaos_rig.glb",
				"sc3d/dragonling_bossmage_idle_a.glb",
			].includes(path);
		expect(
			modelFiles(
				"sc3d/pf_dragonling_strongjumper_chaos",
				other,
				"sc3d/dragonling_strongjumper_chaos_rig.glb"
			)?.idle
		).toBeUndefined();
	});

	test("friendlies play the idle their clips are named for", () => {
		// The APK names of 14.4.0: these rigs stood in a T-pose before.
		const files = new Set([
			"sc3d/civilian_02_rig.glb",
			"sc3d/civilian_idle_01.glb",
			"sc3d/npc_field_researcher_rig.glb",
			"sc3d/field_researcher_idle_a.glb",
			"sc3d/field_researcher_idle_calm_a.glb",
			"sc3d/npc_support_cat_rig.glb",
			"sc3d/npc_support_cat_prison_rig.glb",
			"sc3d/supportcat_idle_a.glb",
			"sc3d/supportcat_prison_idle_a.glb",
			"sc3d/pigeon_geo_rig.glb",
			"sc3d/pigeon_idle.glb",
			"sc3d/spirit_soldier_pitchfork_rig.glb",
			"sc3d/dragonling_spiritsoldier_idle_a.glb",
		]);
		const has = (path: string) => files.has(path);
		const idleOf = (rig: string) =>
			modelFiles(`sc3d/pf_${rig}`, has, `sc3d/${rig}_rig.glb`)?.idle;
		expect(idleOf("civilian_02")).toBe("sc3d/civilian_idle_01.glb");
		expect(idleOf("npc_field_researcher")).toBe(
			"sc3d/field_researcher_idle_a.glb"
		);
		expect(idleOf("npc_support_cat")).toBe("sc3d/supportcat_idle_a.glb");
		expect(idleOf("npc_support_cat_prison")).toBe(
			"sc3d/supportcat_prison_idle_a.glb"
		);
		expect(idleOf("pigeon_geo")).toBe("sc3d/pigeon_idle.glb");
		expect(idleOf("spirit_soldier_pitchfork")).toBe(
			"sc3d/dragonling_spiritsoldier_idle_a.glb"
		);
	});

	test("a cut or damaged prefab throws, it is never half read", () => {
		const whole = bytes("pf_dragonling_dungeonbossmelee_guardian.scene_bin");
		expect(() => readPrefab(whole.subarray(0, 0xb0), kindOf)).toThrow(
			"texture slots"
		);
		expect(() => readPrefab(whole.subarray(0, 0x48), kindOf)).toThrow(
			"texture slots"
		);
		expect(() => readPrefab(new Uint8Array(2 * 1_048_576), kindOf)).toThrow(
			"over"
		);
		// A damaged name length reads as a block naming no material (the game
		// has such blocks, e.g. pf_dragonling_weakmelee_hard): it then changes
		// no material, so the damage cannot put a texture on the wrong one.
		const names = whole.slice();
		names[0x41] = 0xff;
		expect(readPrefab(names, kindOf).materials[0]?.names).toEqual([]);
	});

	test("a slot that is not an output of its block's graphs throws", () => {
		const prefab = readPrefab(
			bytes("pf_dragonling_dungeonbossmelee_guardian.scene_bin"),
			idKind(ids)
		);
		const [body] = prefab.materials;
		if (body) {
			body.slots.diffuseTex2D = "323f797c00000000000000000000000f";
		}
		expect(() => prefabVariant(prefab, ids, outputsOf)).toThrow(
			"not an output"
		);
	});

	test("ALL_MATERIALS is the game's name for every material", () => {
		expect(ALL_MATERIALS).toBe(":reserved:AllMaterial");
	});
});

describe("texture graph", () => {
	test("outputs by name and id, each with its own .sctx file", () => {
		const outputs = readGraph(
			bytes("tg_dragonling_dungeonbossmelee_guardian.tgbin")
		);
		expect(outputs.map((o) => [o.name, o.id])).toEqual([
			["texture0", "323f797c46aac43586181ba06a3c2c24"],
			["texture1", "323f797cd9abc436391a1ba06a3d2c24"],
			["texture2", "323f797c20a7c43320151ba06a3a2c24"],
		]);
		for (const output of outputs) {
			expect(new TextDecoder().decode(output.texture.subarray(8, 12))).toBe(
				"SCTX"
			);
		}
		expect(outputs.map((o) => o.texture.length)).toEqual([
			77_777, 77_697, 49_670,
		]);
	});

	test("a graph cut short throws", () => {
		const whole = bytes("tg_dragonling_dungeonbossmelee_guardian.tgbin");
		expect(() => readGraph(whole.subarray(0, 200))).toThrow();
		expect(() => readGraph(whole.subarray(0, 100_000))).toThrow(
			"does not point at an .sctx file"
		);
	});
});

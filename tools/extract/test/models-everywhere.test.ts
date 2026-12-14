import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { modelOf, recordCharacters } from "../src/import/art-links";
import type { DraftEntity } from "../src/import/entity-factory";
import { ExtractedData } from "../src/import/load";
import type { ModelEntry, ModelManifest } from "../src/models/manifest";
import { characterPrefabs, gearModelPrefab } from "../src/models/wanted";
import { draft } from "./art-link-fixtures";
import { modelFile, tempDir } from "./helpers";

/*
 * Every record whose character or item has a 3D model in the game gets it.
 * One case per cause found in the 14.4.0 data (12 Dec 2026), with the
 * game's own names:
 * - event characters of types the models step left out (the escorted
 *   Researcher, the protected Engineer, the running ne.co cat, the escorted
 *   Hefty Spirit);
 * - friendly characters a new record kind shows (the hungry Geckorin, the
 *   Plump Spirit soldier), linked by their character keys whatever the kind;
 * Passives and upgrade cores stay out (see the last block).
 */

const characterRow = (CharacterType: string, GraphicsAsset: string) => ({
	CharacterType,
	GraphicsAsset,
});

/** characters.csv rows of 14.4.0, as run.ts writes them. */
const CHARACTERS: [string, ReturnType<typeof characterRow>][] = [
	["Player", characterRow("Player", "sc3d/pf_player")],
	["mount_lizard_01", characterRow("Mount", "sc3d/pf_mount_lizard_base")],
	[
		"DragonlingWeakMelee",
		characterRow("Normal", "sc3d/pf_dragonling_weakmelee_base"),
	],
	["RetreatingBeetle", characterRow("Strong", "sc3d/pf_scavanger_base")],
	[
		"W00_ANOMALY_RESEARCH_Researcher",
		characterRow("Escort", "sc3d/pf_field_researcher"),
	],
	[
		"W00_ANOMALY_RESEARCH_Engineer",
		characterRow("ProtectAntenna", "sc3d/pf_engineer"),
	],
	["RunningCat", characterRow("RunningNpc", "sc3d/pf_npc_support_cat")],
	[
		"DragonlingEscort",
		characterRow("Escort", "sc3d/pf_dragonling_spiritsoldier_noweapon"),
	],
	[
		"DragonlingNpcDeliver_Berry",
		characterRow("NeutralFriend", "sc3d/pf_npc_hungry_lizard"),
	],
	[
		"DragonlingFriendlySoldier",
		characterRow("Soldier", "sc3d/pf_dragonling_spiritsoldier"),
	],
	["EscortNpcEvent", characterRow("Escort", "sc3d/pf_tacticaldog")],
	["NoPrefab", characterRow("Npc", "")],
];

function charactersData(): ExtractedData {
	const dir = tempDir();
	const write = (path: string, value: unknown) => {
		mkdirSync(dirname(join(dir, path)), { recursive: true });
		writeFileSync(join(dir, path), JSON.stringify(value));
	};
	write("manifest.json", { gameVersion: "14.4.0", worlds: [] });
	write("localization/en.json", {});
	write(
		"tables/csv_logic/characters.json",
		CHARACTERS.map(([name, row]) => ({ name, rows: [row] }))
	);
	return new ExtractedData(dir);
}

const entry = (label: string): ModelEntry => ({
	animated: true,
	bytes: 10,
	file: modelFile(label),
	from: [],
	graphTextures: 0,
	size: [1, 1, 1],
	textures: 1,
	triangles: 12,
});

const manifest: ModelManifest = {
	characters: {
		DragonlingEscort: "dragonling_spiritsoldier_noweapon",
		DragonlingNpcDeliver_Berry: "npc_hungry_lizard",
		RunningCat: "npc_support_cat",
		W00_ANOMALY_RESEARCH_Researcher: "field_researcher",
	},
	createdAt: "",
	failures: [],
	gameVersion: "14.4.0",
	gear: {
		AttackSpeedGemCommon: "smartring_attackspeed",
		HealPerHitPassive: "passive_vampireteeth",
	},
	models: {
		dragonling_spiritsoldier_noweapon: entry("spiritsoldier_noweapon"),
		field_researcher: entry("field_researcher"),
		npc_hungry_lizard: entry("npc_hungry_lizard"),
		npc_support_cat: entry("npc_support_cat"),
		passive_vampireteeth: entry("passive_vampireteeth"),
		smartring_attackspeed: entry("smartring_attackspeed"),
	},
	tools: {},
	unresolved: [],
};

describe("characterPrefabs", () => {
	test("wants every character a record can show, of any type", () => {
		const wanted = characterPrefabs(charactersData());
		expect([...wanted.keys()]).toEqual([
			"DragonlingWeakMelee",
			"RetreatingBeetle",
			"W00_ANOMALY_RESEARCH_Researcher",
			"W00_ANOMALY_RESEARCH_Engineer",
			"RunningCat",
			"DragonlingEscort",
			"DragonlingNpcDeliver_Berry",
			"DragonlingFriendlySoldier",
			"EscortNpcEvent",
		]);
		expect(wanted.get("DragonlingNpcDeliver_Berry")).toBe(
			"sc3d/pf_npc_hungry_lizard"
		);
	});

	test("leaves out the player, mounts and rows with no prefab", () => {
		const wanted = characterPrefabs(charactersData());
		expect(wanted.has("Player")).toBe(false);
		expect(wanted.has("mount_lizard_01")).toBe(false);
		expect(wanted.has("NoPrefab")).toBe(false);
	});
});

describe("modelOf for events", () => {
	test("an escort event shows its escorted character (Heavy Research)", () => {
		const event = draft(
			"event",
			"TID_MAP_EVENT_TYPE_INVASION_ESCORT_ENGINEER",
			{ character: "W00_ANOMALY_RESEARCH_Researcher", spawns: [] }
		);
		expect(modelOf(manifest, event)?.file).toBe(modelFile("field_researcher"));
	});

	test("the running cat event shows ne.co, Spirit Frenzy its Hefty Spirit", () => {
		const neco = draft("event", "TID_RUNNING_CAT", {
			character: "RunningCat",
			spawns: [],
		});
		const frenzy = draft("event", "TID_MAPEVENT_RUNNINGNPC", {
			character: "DragonlingEscort",
			spawns: [],
		});
		expect(modelOf(manifest, neco)?.file).toBe(modelFile("npc_support_cat"));
		expect(modelOf(manifest, frenzy)?.file).toBe(
			modelFile("spiritsoldier_noweapon")
		);
	});
});

describe("modelOf for friendlies and other character records", () => {
	/* The hungry Geckorin of Sanctum Gardens, a friendly record. */
	const friendly = (data: unknown): DraftEntity =>
		draft("friendly", "DragonlingNpcDeliver_Berry", data);

	test("links the model by the record's character key", () => {
		const lizard = modelFile("npc_hungry_lizard");
		expect(
			modelOf(manifest, friendly({ character: "DragonlingNpcDeliver_Berry" }))
				?.file
		).toBe(lizard);
		expect(
			modelOf(
				manifest,
				friendly({ variants: [{ character: "DragonlingNpcDeliver_Berry" }] })
			)?.file
		).toBe(lizard);
		expect(
			modelOf(
				manifest,
				friendly({ characters: ["DragonlingNpcDeliver_Berry"] })
			)?.file
		).toBe(lizard);
	});

	test("a record with no character key gets none", () => {
		expect(modelOf(manifest, friendly({ resource: "Berry" }))).toBeUndefined();
	});
});

describe("recordCharacters", () => {
	test("character, then variants in order, then characters, each once", () => {
		expect(
			recordCharacters(
				draft("monster", "x", {
					character: "RunningCat",
					characters: ["DragonlingEscort", "RunningCat"],
					variants: [
						{ character: "DragonlingWeakMelee" },
						{ character: "RunningCat" },
						{ name: "no character" },
					],
				})
			)
		).toEqual(["RunningCat", "DragonlingWeakMelee", "DragonlingEscort"]);
	});

	test("ignores links that are not character keys", () => {
		expect(
			recordCharacters(
				draft("area", "w01", {
					characters: [{ character: "RunningCat" }],
					variants: "none",
				})
			)
		).toEqual([]);
	});
});

/*
 * Passives and upgrade cores keep their game icons (14 Dec 2026): their
 * prefabs drew every passive as the same yellow cartridge and every core as
 * a dark smart ring, where the game shows the charm and the pink diamond
 * crystal.
 */
describe("passives and upgrade cores", () => {
	const gearRow = (Type: string, GraphicsAsset: string) => ({
		ForPlayer: true,
		GraphicsAsset,
		Type,
	});

	test("the models step makes none for them", () => {
		expect(
			gearModelPrefab(gearRow("Passive", "sc3d/pf_passive_vampireteeth"))
		).toBeUndefined();
		expect(
			gearModelPrefab(gearRow("PowerGem", "sc3d/pf_smartring_attackspeed"))
		).toBeUndefined();
		expect(gearModelPrefab(gearRow("Weapon", "sc3d/pf_sword"))).toBe(
			"sc3d/pf_sword"
		);
	});

	test("their records link none, even from an older models.json", () => {
		const teeth = draft("passive", "HealPerHitPassive", {
			gearType: "Passive",
			levels: [],
		});
		const ring = draft("upgradeCore", "AttackSpeedGemCommon", {
			gearType: "PowerGem",
			levels: [],
		});
		expect(modelOf(manifest, teeth)).toBeUndefined();
		expect(modelOf(manifest, ring)).toBeUndefined();
	});
});

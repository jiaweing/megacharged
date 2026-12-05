import { describe, expect, test } from "bun:test";

import type { EntityRef } from "@mocodb/game-data/entity";
import {
	legacyQuestline,
	type QuestlineDetails,
	type QuestlineStep,
} from "@mocodb/game-data/questline";

import { buildImport } from "../src/import/build";
import type { DraftEntity } from "../src/import/entity-factory";
import { area, entry, writeExtract } from "./import-fixtures";

/* Questlines from the quest steps in the map scripts. A made-up game. */

const quest = (questline: string, row: Record<string, unknown>) => ({
	questline,
	type: "quest",
	...row,
});

const fieldScript = [
	{ msg: "TID_HELLO", type: "message" },
	quest("BerryRun", {
		activeMsg: "TID_S1_ACTIVE",
		journalMsg: "TID_S1_JOURNAL",
		msg: "TID_S1",
		objectives: [
			{ amount: 3, area: [4, 5, 2], resource: "Berry", type: "resource" },
		],
		reward: { amount: 2, resource: "CoreGem", type: "resource" },
	}),
	quest("BerryRun", {
		activeMsg: "TID_S2_ACTIVE",
		objectives: [{ code: 1, type: "meet" }],
		reward: { amount: 500, type: "xp" },
	}),
	quest("BerryRun", {
		msg: "TID_S3",
		objectives: [{ code: 7, type: "encounter" }],
		reward: { amount: 50, type: "universalEnergy" },
	}),
	quest("BerryRun", {
		msg: "TID_S4",
		objectives: [{ code: 2, step: 3, type: "talk" }],
		reward: { cosmetic: "cos_kalevalan_hat_01", type: "cosmetic" },
	}),
	quest("BerryRun", {
		msg: "TID_S5",
		objectives: [{ code: 4, type: "unlock" }],
		reward: { type: "weaponUnlock", weapon: "WolfStick" },
	}),
	quest("BerryRun", {
		msg: "TID_REPEAT",
		objectives: [{ code: 3, type: "meet" }],
		reward: { encounterCode: 7, type: "encounterUnlock" },
	}),
	quest("BerryRun", {
		msg: "TID_REPEAT",
		objectives: [],
		reward: { amount: 0, resource: "", type: "resource" },
	}),
	quest("BerryRun", { msg: "TID_NO_TEXT", objectives: [] }),
	quest("", { msg: "TID_S1", objectives: [] }),
];

const built = buildImport(
	writeExtract({
		english: {
			TID_CAVE: "Cave",
			TID_CAVE_STEP: "Look around",
			TID_FIELD: "Field",
			TID_GEAR_CORE: "CHARGED CORE",
			TID_KALEVALAN_HAT_01: "Forest Halo",
			TID_KIT_STICK: "WOLF STICK",
			TID_MSL_ENCOUNTER_BANNER_NAME: "CHAOS FOG",
			TID_QL_BERRY: "BERRY RUN",
			TID_QL_CAVE: "CAVE TRIP",
			TID_QL_NONE: "NO STEPS",
			TID_QUEST_NPC_TIKKU: "Tikku",
			TID_REPEAT: "Keep going",
			TID_RES_BERRY: "SUN BERRY",
			TID_RES_CORE: "CHARGED CORE",
			TID_S1: "Bring me berries!",
			TID_S1_ACTIVE: "Find berries",
			TID_S1_JOURNAL: "Collect <AMOUNT> <RESOURCENAME>",
			TID_S2_ACTIVE: "Meet Tikku",
			TID_S3: "Clear the fog",
			TID_S4: "Talk to Luna",
			TID_S5: "Help the engineer",
			TID_VISITOR_LUNA_SHORT: "Luna",
		},
		maps: {
			c01_m01_field: {
				prefabs: [
					"pf_quest_tikku",
					"pf_quest_luna",
					"pf_generic_interactionpoint_site",
					"pf_quest_engineer",
				],
				scripts: [
					fieldScript,
					{ encounters: [{ code: 7, nexus: [2, 3, 1], spawners: [] }] },
				],
			},
			c01_m02_cave: {
				scripts: [
					[
						quest("CaveTrip", {
							msg: "TID_CAVE_STEP",
							objectives: [{ code: 99, type: "meet" }],
							reward: { mount: "mount_x", type: "mount" },
						}),
					],
				],
			},
		},
		tables: {
			battle_kits: [entry("WolfStick", { TID: "TID_KIT_STICK" })],
			battle_scenes: [
				area("c01_m01_Field", { TID: "TID_FIELD" }),
				area("c01_m02_Cave", { TID: "TID_CAVE", WorldType: "Testing" }),
			],
			gear: [
				entry("CoreGem", {
					ForPlayer: true,
					TID: "TID_GEAR_CORE",
					Type: "PowerGem",
				}),
			],
			questlines: [
				entry("BerryRun", { TID: "TID_QL_BERRY" }),
				entry("CaveTrip", { TID: "TID_QL_CAVE" }),
				entry("NoSteps", { TID: "TID_QL_NONE" }),
			],
			resources: [
				entry("Berry", { TID: "TID_RES_BERRY" }),
				entry("CoreGem", { TID: "TID_RES_CORE" }),
			],
		},
		worlds: {
			"6": {
				campaignId: 1,
				code: 6,
				name: "Campaign 1",
				openAreas: [
					{
						code: 1,
						height: 8,
						map: "c01_m01_field",
						scene: "c01_m01_Field",
						width: 8,
						worldX: 0,
						worldY: 0,
					},
				],
			},
		},
	})
).entities;

const record = (key: string): DraftEntity => {
	const found = built.find((e) => e.kind === "questline" && e.key === key);
	if (!found) {
		throw new Error(`no questline ${key}`);
	}
	return found;
};
const details = (key: string): QuestlineDetails =>
	record(key).data as QuestlineDetails;
const { steps } = details("BerryRun");
const stepAt = (index: number): QuestlineStep => {
	const found = steps[index];
	if (!found) {
		throw new Error(`no step ${index}`);
	}
	return found;
};
const FIELD: EntityRef = { key: "c01_m01_Field", kind: "area" };
const CAVE: EntityRef = { key: "c01_m02_Cave", kind: "area" };
const releasedScenes = new Set(
	built.filter((e) => e.released).map((e) => `${e.kind}:${e.key}`)
);
const released = (ref: EntityRef): boolean =>
	releasedScenes.has(`${ref.kind}:${ref.key}`);

describe("release and places", () => {
	test("a questline with steps in a released area and a name is released", () => {
		expect(record("BerryRun").released).toBe(true);
		expect(record("CaveTrip").released).toBe(false);
		expect(record("NoSteps").released).toBe(false);
	});

	test("areas, campaign and the place of each step come from the map", () => {
		const data = details("BerryRun");
		expect(data.areas).toEqual([FIELD]);
		expect(data.campaign?.kind).toBe("campaign");
		expect(stepAt(0).place).toEqual({
			area: FIELD,
			campaign: data.campaign,
			scene: "c01_m01_field",
		});
		expect(details("CaveTrip").areas).toEqual([CAVE]);
		expect(details("CaveTrip").campaign).toBeUndefined();
	});

	test("steps without English text or questline name are left out", () => {
		expect(steps.map((step) => step.text)).toEqual([
			"Collect 3 Sun Berry",
			"Meet Tikku",
			"Clear the fog",
			"Talk to Luna",
			"Help the engineer",
			"Keep going",
			"Keep going",
		]);
	});

	test("step keys are the text keys, made unique in step order", () => {
		expect(steps.map((step) => step.key)).toEqual([
			"TID_S1_JOURNAL",
			"TID_S2_ACTIVE",
			"TID_S3",
			"TID_S4",
			"TID_S5",
			"TID_REPEAT",
			"TID_REPEAT-2",
		]);
	});
});

describe("objectives", () => {
	test("a resource objective has its amount, name and circle centre", () => {
		expect(stepAt(0).objectives).toEqual([
			{
				amount: 3,
				name: "Sun Berry",
				text: "3 x Sun Berry",
				type: "resource",
				x: 4,
				y: 5,
			},
		]);
	});

	test("meet, talk and unlock point at their prefab marker", () => {
		expect(stepAt(1).objectives).toEqual([
			{
				markerId: "p0",
				name: "Tikku",
				text: "Meet tikku",
				type: "meet",
				x: 0.5,
				y: 1.5,
			},
		]);
		expect(stepAt(3).objectives).toEqual([
			{
				markerId: "p1",
				name: "Luna",
				text: "talk",
				type: "talk",
				x: 1.5,
				y: 1.5,
			},
		]);
		expect(stepAt(4).objectives).toEqual([
			{ markerId: "p3", text: "unlock", type: "unlock", x: 3.5, y: 1.5 },
		]);
		expect(stepAt(5).objectives[0]?.name).toBeUndefined();
	});

	test("an encounter points at its Chaos Fog marker", () => {
		expect(stepAt(2).objectives).toEqual([
			{
				markerId: "e7",
				text: "Clear Chaos Fog 7",
				type: "encounter",
				x: 2.5,
				y: 3.5,
			},
		]);
	});

	test("an objective whose prefab is not on the map has no marker", () => {
		const [cave] = details("CaveTrip").steps;
		expect(cave?.objectives).toEqual([{ text: "Meet 99", type: "meet" }]);
	});
});

describe("rewards", () => {
	test("every reward type of the scripts gets a line, gear gets its record", () => {
		expect(steps.map((step) => step.reward)).toEqual([
			{
				amount: 2,
				ref: { key: "CoreGem", kind: "upgradeCore" },
				text: "2 x Charged Core",
				type: "resource",
			},
			{ amount: 500, text: "500 XP", type: "xp" },
			{ amount: 50, text: "50 x Universal energy", type: "universalEnergy" },
			{ text: "Forest Halo", type: "cosmetic" },
			{ text: "Wolf Stick", type: "weaponUnlock" },
			{ text: "Chaos Fog 7", type: "encounterUnlock" },
			undefined,
		]);
	});
});

describe("plain form for /api/entities/questline", () => {
	test("keeps area, objective lines and the old reward types only", () => {
		const plain = JSON.parse(
			JSON.stringify(legacyQuestline(details("BerryRun"), released))
		);
		expect(plain).toEqual({
			area: FIELD,
			steps: [
				{
					objectives: ["3 x Sun Berry"],
					reward: "2 x Charged Core",
					text: "Collect 3 Sun Berry",
				},
				{ objectives: ["Meet tikku"], reward: "500 XP", text: "Meet Tikku" },
				{ objectives: ["Clear Chaos Fog 7"], text: "Clear the fog" },
				{ objectives: ["talk"], text: "Talk to Luna" },
				{ objectives: ["unlock"], text: "Help the engineer" },
				{
					objectives: ["Meet generic interactionpoint site"],
					text: "Keep going",
				},
				{ objectives: [], text: "Keep going" },
			],
		});
	});

	test("a questline in hidden areas only gives no area", () => {
		expect(legacyQuestline(details("CaveTrip"), released).area).toBeUndefined();
	});
});

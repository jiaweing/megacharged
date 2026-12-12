import { describe, expect, test } from "bun:test";

import type {
	CreatureData,
	EventData,
	MaterialData,
} from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import type { DraftEntity } from "../src/import/entity-factory";
import { area, entry, writeExtract } from "./import-fixtures";

/*
 * Friendly characters (spirits, researchers, cats) and the materials
 * creatures drop. A made-up game in the shape of 14.4.0: a Plump Spirit
 * (Soldier) drops a Soldier Mask, a researcher runs in an event, and the
 * ne.co cat carries an event text that is only its own name.
 */

const built = buildImport(
	writeExtract({
		english: {
			TID_COIN: "COIN",
			TID_FIELD: "Field",
			TID_GRUB: "Grub",
			TID_HEAVY: "HEAVY RESEARCH",
			TID_LOCKED: "Locked Field",
			TID_MASK: "SOLDIER MASK",
			TID_NECO: "ne.co",
			TID_NECO_EVENT: "ne.co",
			TID_PLUMP: "Plump Spirit",
			TID_PLUMP_SCIENCE: "spiritus plenus",
			TID_PLUMP_SILLY: "Plump Spirits join the fight.",
			TID_RESEARCHER: "mo.co Researcher",
			TID_SHY: "Shy Spirit",
			TID_SILLY_EMPTY: "<EMPTY>",
			TID_SNIFFER: "mo.co Sniffer",
			TID_SNIFFERS: "SO MANY SNIFFERS!",
			TID_UNROLLED: "Never Rolled",
		},
		maps: {
			c01_m01_field: {
				zones: ["z_grub", "z_neco", "z_plump", "z_researcher"],
			},
			c01_m09_locked: { zones: ["z_shy"] },
		},
		tables: {
			achievements: [
				entry("BestiaryPlump", {
					BestiaryEntryCondition: "Plump",
					ScientificName: "TID_PLUMP_SCIENCE",
					SillyDescription: "TID_PLUMP_SILLY",
				}),
				entry("BestiaryGrub", {
					BestiaryEntryCondition: "Grub",
					SillyDescription: "TID_SILLY_EMPTY",
				}),
			],
			battle_scenes: [
				area("c01_m01_Field", {
					RandomEvent1: "SnifferEvent",
					RandomEvent1Chance: 500,
					RandomEvent2: "UnrolledEvent",
					RandomEvent2Chance: 0,
					TID: "TID_FIELD",
				}),
				area("c01_m09_Locked", { TID: "TID_LOCKED", WorldType: "Testing" }),
			],
			characters: [
				entry("Grub", {
					BestiaryEntry: "Grub",
					CharacterType: "Normal",
					LootProfile: "GrubLoot",
					TID: "TID_GRUB",
				}),
				entry("PlumpSpirit", {
					BestiaryEntry: "Plump",
					CharacterType: "Soldier",
					LootProfile: "PlumpLoot",
					TID: "TID_PLUMP",
				}),
				entry("NecoCat", {
					CharacterType: "RunningNpc",
					EventTID: "TID_NECO_EVENT",
					TID: "TID_NECO",
				}),
				entry("Researcher", {
					CharacterType: "RunningNpc",
					EventTID: "TID_HEAVY",
					TID: "TID_RESEARCHER",
				}),
				entry("ShySpirit", {
					CharacterType: "Escort",
					LootProfile: "ShyNoDrop",
					TID: "TID_SHY",
				}),
				entry("Boulder", { CharacterType: "NeutralFriend", TID: "TID_GRUB" }),
				entry("SnifferEvent", {
					CharacterType: "Escort",
					EventTID: "TID_SNIFFERS",
					TID: "TID_SNIFFER",
				}),
				entry("UnrolledEvent", {
					CharacterType: "Escort",
					EventTID: "TID_UNROLLED",
					TID: "TID_UNROLLED",
				}),
			],
			loot_profiles: [
				{
					name: "GrubLoot",
					rows: [{ Guaranteed: true, Resources: "Coin" }],
				},
				{
					name: "PlumpLoot",
					rows: [
						{ Guaranteed: true, Resources: "Coin" },
						{ Resources: "SoldierMask", Weight: 20 },
					],
				},
				// A NoDrop profile names a resource with neither flag: no drop.
				{ name: "ShyNoDrop", rows: [{ Resources: "SoldierMask" }] },
			],
			resources: [
				entry("Coin", { TID: "TID_COIN", Type: "Resource" }),
				entry("SoldierMask", {
					MaxStorageCount: 40,
					Rarity: "Rare",
					TID: "TID_MASK",
					Type: "Resource",
				}),
			],
			zones: [
				entry("z_grub", { NPC: "Grub" }),
				entry("z_neco", { NPC: "NecoCat" }),
				entry("z_plump", { NPC: "PlumpSpirit" }),
				entry("z_researcher", { NPC: "Researcher" }),
				entry("z_shy", { NPC: "ShySpirit" }),
			],
		},
	})
).entities;

const find = (kind: string, slug: string): DraftEntity | undefined =>
	built.find((e) => e.kind === kind && e.slug === slug);

const record = (kind: string, slug: string): DraftEntity => {
	const found = find(kind, slug);
	if (!found) {
		throw new Error(`no ${kind} ${slug}`);
	}
	return found;
};

describe("friendlies", () => {
	test("friendly character types become friendly records, with their spawns", () => {
		const plump = record("friendly", "plump-spirit");
		expect(plump.released).toBe(true);
		expect((plump.data as CreatureData).spawns.length).toBeGreaterThan(0);
		expect(
			(plump.data as CreatureData).variants.map((v) => v.characterType)
		).toEqual(["Soldier"]);
	});

	test("the bestiary gives a friendly its words and scientific name", () => {
		const plump = record("friendly", "plump-spirit");
		expect(plump.description).toBe("Plump Spirits join the fight.");
		expect(plump.searchText).toContain("spiritus plenus");
	});

	test("a friendly only on a hidden map stays hidden", () => {
		expect(record("friendly", "shy-spirit").released).toBe(false);
	});

	test("neutral props are not friendlies", () => {
		expect(built.some((e) => e.kind === "friendly" && e.key === "TID_GRUB")).toBe(
			false
		);
	});

	test("a friendly in an event is both the event and the friendly", () => {
		const event = record("event", "heavy-research");
		const researcher = record("friendly", "moco-researcher");
		expect((event.data as EventData).spawns.length).toBeGreaterThan(0);
		expect((researcher.data as CreatureData).spawns.length).toBeGreaterThan(0);
	});

	test("an event text that is only the friendly's own name is not an event", () => {
		expect(record("friendly", "neco").name).toBe("ne.co");
		expect(record("friendly", "neco").searchText).toContain("neco");
		expect(find("event", "neco")).toBeUndefined();
	});
});

describe("random map events", () => {
	test("an event that a released area rolls is released, with its friendly", () => {
		const event = record("event", "so-many-sniffers");
		const sniffer = record("friendly", "moco-sniffer");
		expect(event.released).toBe(true);
		expect(sniffer.released).toBe(true);
		expect(sniffer.releaseRule).toContain("random event");
		expect((sniffer.data as CreatureData).spawns).toEqual([
			{
				area: { key: "c01_m01_Field", kind: "area" },
				encounter: false,
				placements: 0,
				randomEvent: true,
				zone: "",
			},
		]);
	});

	test("a slot with chance 0 never rolls", () => {
		expect(find("friendly", "never-rolled")).toBeUndefined();
	});
});

describe("materials", () => {
	test("a creature lists the materials it drops, not the coins", () => {
		expect((record("friendly", "plump-spirit").data as CreatureData).drops).toEqual(
			[{ key: "SoldierMask", kind: "material" }]
		);
		expect((record("monster", "grub").data as CreatureData).drops).toBeUndefined();
	});

	test("a material names who drops it and is released by them", () => {
		const mask = record("material", "soldier-mask");
		expect(mask.name).toBe("Soldier Mask");
		expect(mask.released).toBe(true);
		expect((mask.data as MaterialData).droppedBy).toEqual([
			{ key: "TID_PLUMP", kind: "friendly" },
		]);
		expect(mask.stats.map((stat) => [stat.source, stat.value])).toEqual([
			["resources.Rarity", "Rare"],
			["resources.MaxStorageCount", 40],
		]);
	});

	test("a NoDrop loot profile drops nothing", () => {
		expect(
			(record("friendly", "shy-spirit").data as CreatureData).drops
		).toBeUndefined();
	});

	test("currencies are not materials", () => {
		expect(built.some((e) => e.kind === "material" && e.key === "Coin")).toBe(
			false
		);
	});
});

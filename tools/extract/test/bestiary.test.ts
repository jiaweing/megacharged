import { expect, test } from "bun:test";

import type { CreatureData } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import { area, entry, writeExtract } from "./import-fixtures";

/*
 * The words of the game's bestiary on monsters and bosses, in the shape of
 * 14.4.0: a boss with a text, a monster whose text is left blank, and an idol
 * that also stands as a statue with an entry of its own.
 */
const built = buildImport(
	writeExtract({
		english: {
			TID_EMPTY: "<EMPTY>",
			TID_FIELD: "Field",
			TID_GRUB: "Grub",
			TID_IDOL: "Awakened Idol",
			TID_IDOL_SILLY: "One of the Idols has come alive!",
			TID_MAMA: "Mama Boomer",
			TID_MAMA_SCIENCE: "boomis materna",
			TID_MAMA_SILLY: "A ginormous Boomer.",
			TID_STATUE_SILLY: "A statue that comes alive.",
		},
		maps: {
			c01_m01_field: {
				zones: ["z_grub", "z_mama", "z_idol", "z_idol_2", "z_statue"],
			},
		},
		tables: {
			achievements: [
				entry("BestiaryMama", {
					BestiaryEntryCondition: "Mama",
					ScientificName: "TID_MAMA_SCIENCE",
					SillyDescription: "TID_MAMA_SILLY",
				}),
				entry("BestiaryGrub", {
					BestiaryEntryCondition: "Grub",
					ScientificName: "TID_EMPTY",
					SillyDescription: "TID_EMPTY",
				}),
				entry("BestiaryStatue", {
					BestiaryEntryCondition: "Statue",
					SillyDescription: "TID_STATUE_SILLY",
				}),
				entry("BestiaryIdol", {
					BestiaryEntryCondition: "Idol",
					SillyDescription: "TID_IDOL_SILLY",
				}),
			],
			battle_scenes: [area("c01_m01_Field", { TID: "TID_FIELD" })],
			characters: [
				entry("Grub", {
					BestiaryEntry: "Grub",
					CharacterType: "Normal",
					TID: "TID_GRUB",
				}),
				entry("MamaBoomer", {
					BestiaryEntry: "Mama",
					CharacterType: "Boss",
					TID: "TID_MAMA",
				}),
				entry("AStatue", {
					BestiaryEntry: "Statue",
					CharacterType: "Normal",
					TID: "TID_IDOL",
				}),
				entry("Idol", {
					BestiaryEntry: "Idol",
					CharacterType: "Normal",
					TID: "TID_IDOL",
				}),
			],
			zones: [
				entry("z_grub", { NPC: "Grub" }),
				entry("z_mama", { NPC: "MamaBoomer" }),
				entry("z_idol", { NPC: "Idol" }),
				entry("z_idol_2", { NPC: "Idol" }),
				entry("z_statue", { NPC: "AStatue" }),
			],
		},
	})
);
const record = (name: string) =>
	built.entities.find((found) => found.name === name);

test("the bestiary gives a boss its words and scientific name", () => {
	const mama = record("Mama Boomer");
	expect(mama?.kind).toBe("boss");
	expect(mama?.description).toBe("A ginormous Boomer.");
	expect((mama?.data as CreatureData | undefined)?.scientificName).toBe(
		"boomis materna"
	);
});

test("a text that the game leaves blank is not shown", () => {
	const grub = record("Grub");
	expect(grub?.kind).toBe("monster");
	expect(grub?.description).toBeUndefined();
	expect(grub?.data).not.toHaveProperty("scientificName");
});

test("a creature with two entries has the words of its usual character", () => {
	expect(record("Awakened Idol")?.description).toBe(
		"One of the Idols has come alive!"
	);
});

import { describe, expect, test } from "bun:test";
import type { AreaData } from "@mocodb/game-data/entity";

import { buildImport } from "../src/import/build";
import { area, entry, writeExtract } from "./import-fixtures";

/* Landmarks of the areas (src/import/landmarks.ts), from a made-up game. */

const data = writeExtract({
	english: {
		TID_MEADOW: "Paper Meadow",
		TID_MEADOW_MAP_landmark_1: "A very old swing.",
		TID_MEADOW_MAP_landmark_1_name: "Old Swing",
		TID_MEADOW_MAP_landmark_2: "Nobody knows who built it.",
		TID_MEADOW_MAP_landmark_2_name: "Tin Tower",
		TID_NOWHERE_landmark_1: "Not in the game yet.",
		TID_NOWHERE_landmark_1_name: "Lost Lamp",
		TID_OLD: "Test Stone",
	},
	maps: { meadow_map: {} },
	tables: {
		achievements: [
			entry("TID_MEADOW_MAP_landmark_1"),
			entry("TID_MEADOW_MAP_landmark_2_name"),
			entry("TID_MEADOW_MAP_landmark_3_name"),
			entry("TID_NOWHERE_landmark_1"),
			entry("Bestiary_Landmark_ExplorationMap01_1", {
				ScientificName: "TID_OLD",
			}),
			entry("KillTenBats"),
		],
		battle_scenes: [
			area("MeadowScene", {
				SceneJSON: "scene/meadow_map.json",
				TID: "TID_MEADOW",
			}),
		],
	},
	worlds: {
		meadow: { name: "meadow", openAreas: [{ scene: "MeadowScene" }] },
	},
});

const { entities } = buildImport(data);
const landmarks = entities.filter((item) => item.kind === "landmark");

describe("landmarks", () => {
	test("each has its name, its story and its area", () => {
		const released = landmarks.filter((item) => item.released);
		expect(
			released.map(({ data: facts, description, name }) => ({
				description,
				facts,
				name,
			}))
		).toEqual([
			{
				description: "A very old swing.",
				facts: { area: { key: "MeadowScene", kind: "area" } },
				name: "Old Swing",
			},
			{
				description: "Nobody knows who built it.",
				facts: { area: { key: "MeadowScene", kind: "area" } },
				name: "Tin Tower",
			},
		]);
	});

	test("one without a name or on a map that is not out stays hidden", () => {
		expect(
			landmarks.filter((item) => !item.released).map((item) => item.key)
		).toEqual([
			"TID_MEADOW_MAP_landmark_3_name",
			"TID_NOWHERE_landmark_1",
			"Bestiary_Landmark_ExplorationMap01_1",
		]);
	});

	test("the area lists its landmarks", () => {
		const meadow = entities.find((item) => item.key === "MeadowScene");
		expect((meadow?.data as AreaData | undefined)?.landmarks).toEqual([
			{ key: "TID_MEADOW_MAP_landmark_1", kind: "landmark" },
			{ key: "TID_MEADOW_MAP_landmark_2_name", kind: "landmark" },
		]);
	});
});

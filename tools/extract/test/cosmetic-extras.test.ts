import { describe, expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { COSMETICS_TABLE } from "../src/cosmetics";
import {
	buildCosmeticExtras,
	EMOTE_SLOT,
	TITLE_SLOT,
	titleColor,
} from "../src/import/cosmetic-extras";
import { entry, writeExtract } from "./import-fixtures";

/* Emotes and player titles (src/import/cosmetic-extras.ts), from a made-up game. */

const data = writeExtract({
	english: {
		TID_CHEER: "Cheer",
		TID_HERO: "MVP",
		TID_NOBODY: "<EMPTY>",
		TID_WAVE: "Big Wave",
	},
	tables: {
		gear: [
			entry("EmoteCheer", { SubType: "Emote", Type: "Emote" }),
			entry("EmoteWave", { SubType: "Gesture", Type: "Emote" }),
		],
		player_titles: [
			entry("Hero", { Color: "0xffD3D3D3", TID: "TID_HERO" }),
			entry("Nobody", { Color: "0xffffffff", TID: "TID_NOBODY" }),
			entry("Recruit", { Color: "0xffffffff" }),
		],
	},
});

const cosmetic = (name: string, row: Record<string, unknown>) => ({
	name,
	rows: [{ enabledForPlayers: true, ...row }],
});
writeFileSync(
	join(data.dir, "tables", `${COSMETICS_TABLE}.json`),
	JSON.stringify([
		cosmetic("cos_emote_cheer", {
			gearName: "EmoteCheer",
			slot: EMOTE_SLOT,
			TID: "TID_CHEER",
		}),
		cosmetic("cos_emote_cheer_b", {
			gearName: "EmoteCheer",
			slot: EMOTE_SLOT,
			TID: "TID_CHEER",
		}),
		cosmetic("cos_emote_wave", {
			enabledForPlayers: false,
			gearName: "EmoteWave",
			slot: EMOTE_SLOT,
			TID: "TID_WAVE",
		}),
		cosmetic("cos_title_hero", { playerTitle: "Hero", slot: TITLE_SLOT }),
		cosmetic("cos_title_nobody", { playerTitle: "Nobody", slot: TITLE_SLOT }),
		cosmetic("cos_title_recruit", {
			playerTitle: "Recruit",
			slot: TITLE_SLOT,
		}),
		cosmetic("cos_hat", { slot: 1, TID: "TID_CHEER" }),
	])
);

const records = buildCosmeticExtras(data);
const find = (key: string) => records.find((item) => item.key === key);

describe("emotes and player titles", () => {
	test("only the two slots are read", () => {
		expect(records.map(({ key, kind }) => `${kind} ${key}`)).toEqual([
			"emote cos_emote_cheer",
			"emote cos_emote_cheer_b",
			"emote cos_emote_wave",
			"title cos_title_hero",
			"title cos_title_nobody",
			"title cos_title_recruit",
		]);
	});

	test("an emote says what it is, a title its colour", () => {
		expect(find("cos_emote_cheer")).toMatchObject({
			data: { emoteType: "Emote" },
			name: "Cheer",
			released: true,
		});
		expect(find("cos_title_hero")).toMatchObject({
			data: { color: "#d3d3d3" },
			name: "MVP",
			released: true,
		});
	});

	test("copies, items that are off and nameless titles stay hidden", () => {
		for (const key of [
			"cos_emote_cheer_b",
			"cos_emote_wave",
			"cos_title_nobody",
			"cos_title_recruit",
		]) {
			expect(find(key)?.released).toBe(false);
		}
	});

	test("a colour that is no colour is left out", () => {
		expect(titleColor("0xff00ff0A")).toBe("#00ff0a");
		expect(titleColor("red")).toBeUndefined();
		expect(titleColor(undefined)).toBeUndefined();
	});
});

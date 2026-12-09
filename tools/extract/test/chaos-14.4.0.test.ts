import { describe, expect, test } from "bun:test";
import { cpSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { spriteKey } from "../src/art/wanted";
import { linkEntityArt, loadArtManifest } from "../src/import/art-links";
import {
	CHAOS_BADGE,
	chaosBases,
	chaosIconBase,
	isChaosRow,
} from "../src/import/chaos";
import { CHARACTERS } from "../src/import/characters";
import { ExtractedData } from "../src/import/load";
import { draft } from "./art-link-fixtures";
import { writeArtFiles } from "./chaos-fixtures";
import { fixture, tempDir } from "./helpers";

/*
 * The chaos monsters of the real 14.4.0 extract (fixtures/chaos-14.4.0:
 * every IsChaosMonster row of characters.csv and every plain character that
 * shares a model, a name or a character name with one, cut to the columns
 * chaos.ts reads; the loot profiles and resources they drop; their English
 * names; and the art manifest of the 14.4.0 art step cut to their icons,
 * without the image files).
 */

const data = new ExtractedData(fixture("chaos-14.4.0"));
const manifest = loadArtManifest(data.dir);
const bases = chaosBases(data);
const characters = data.table(CHARACTERS);
const english = (character: string | undefined) =>
	data.text(characters.row(character)?.TID);

/** Chaos monster (English name) to base monster (English name, or the sign alone). */
const SHIPPED: Record<string, string> = {
	"Chaos Alpha Charger": "Alpha Charger",
	"Chaos Arrowcat": "Arrowcat",
	"Chaos Axe-hopper": "sign",
	"Chaos Bell": "sign",
	"Chaos Berserker": "Berserker",
	"Chaos Bloom": "Toxic Sapling",
	"Chaos Blower": "sign",
	"Chaos Blue Herring": "sign",
	"Chaos Captain": "sign",
	"Chaos Charger": "Charger",
	"Chaos Corrupt Spirit": "Corrupt Spirit",
	"Chaos Dasher": "sign",
	"Chaos Flower": "Toxic Sapling",
	"Chaos Frost Stomper": "Frost Stomper",
	"Chaos Hammerclaw": "sign",
	"Chaos Harpooner": "Harpooner",
	"Chaos Incinerator": "sign",
	"Chaos Juggler": "Juggler",
	"Chaos Jumper": "Jumper",
	"Chaos Knight": "sign",
	"Chaos Kyudo": "sign",
	"Chaos Lady Bug": "sign",
	"Chaos Mama": "Heavy Boomer",
	"Chaos Papa": "Heavy Scorcher",
	"Chaos Scavenger": "sign",
	"Chaos Scorcher": "Scorcher",
	"Chaos Shuto": "Shuto",
	"Chaos Skitten": "Skitter",
	"Chaos Skitter": "Skitter",
	"Chaos Smasher": "Smasher",
	"Chaos Spear Jumper": "Spear Jumper",
	"Chaos Spitter": "sign",
	"Chaos Statue": "sign",
	"Chaos Toxic Spitter": "sign",
	"Chaos Warclaw": "sign",
	"Chaos Weed": "sign",
	"Chaos Yokozuna": "sign",
	"Draynor The Vibe Vampire": "sign",
	"Scavenger King": "sign",
};

const WEB_FIXTURES = join(
	import.meta.dir,
	"../../../apps/web/src/lib/map/fixtures"
);
const readWeb = (name: string): unknown =>
	JSON.parse(readFileSync(join(WEB_FIXTURES, name), "utf8"));

/** Every name of a "Chaos ..." record on the web's map fixtures. */
function webChaosNames(): Set<string> {
	const names = new Set<string>();
	const walk = (value: unknown): void => {
		if (Array.isArray(value)) {
			const [, layer, label] = value;
			if (
				typeof label === "string" &&
				label.startsWith("Chaos ") &&
				layer !== "chaosFog"
			) {
				names.add(label);
			}
			value.forEach(walk);
		} else if (value && typeof value === "object") {
			const { kind, name } = value as { kind?: unknown; name?: unknown };
			if (
				typeof kind === "string" &&
				typeof name === "string" &&
				name.startsWith("Chaos ")
			) {
				names.add(name);
			}
			Object.values(value).forEach(walk);
		}
	};
	walk(readWeb("campaign-14.4.0.json"));
	walk(readWeb("marker-types-14.4.0.json"));
	return names;
}

describe("chaos monsters of 14.4.0", () => {
	test("every chaos monster has a base or the sign, as shipped", () => {
		const chaos = characters.entries.filter((e) => isChaosRow(e.rows[0]));
		expect(chaos.length).toBe(42);
		expect([...bases.keys()].sort()).toEqual(chaos.map((e) => e.name).sort());
		const shipped = Object.fromEntries(
			[...bases].map(([character, base]) => [
				english(character),
				base.baseIcon ? english(base.base) : "sign",
			])
		);
		expect(shipped).toEqual(SHIPPED);
	});

	test("Papa, Smasher and Corrupt Spirit wear their base monster's icon", () => {
		const of = (character: string) => bases.get(character);
		expect(of("ChaosPapa")?.base).toBe("DragonlingRaidBoss2Open");
		expect(of("ChaosPapa")?.icon).toBe(
			"ui.sc#icon_res_dragonlingraidboss2_base+chaos"
		);
		expect(of("ChaosSmasher")?.base).toBe("DragonlingDungeonBossOpen");
		expect(of("ChaosSmasher")?.icon).toBe(
			"ui.sc#icon_res_dragonlingdungeonboss_base+chaos"
		);
		expect(of("ChaosEnragedSpirit")?.icon).toBe(
			"ui.sc#icon_res_corrupt_spirit_mask+chaos"
		);
		/* The campaign's own copies of the three bosses match. */
		expect(of("c01_m07_ChaosPapa")).toEqual(of("ChaosPapa"));
		expect(of("c01_m07_ChaosSmasher")).toEqual(of("ChaosSmasher"));
		expect(of("c01_m07_ChaosEnragedSpirit")).toEqual(of("ChaosEnragedSpirit"));
	});

	test("every chaos icon is drawn from art the 14.4.0 art step drew", () => {
		expect(manifest?.sprites[spriteKey("ui", CHAOS_BADGE)]).toBeDefined();
		for (const { icon } of bases.values()) {
			const base = chaosIconBase(icon);
			if (base) {
				expect(manifest?.sprites[spriteKey("icon", base)]).toBeDefined();
			} else {
				expect(icon).toBe(CHAOS_BADGE);
			}
		}
	});

	test("every chaos monster of the web fixtures gets its base monster's icon", async () => {
		const names = webChaosNames();
		expect([...names].sort()).toEqual([
			"Chaos Corrupt Spirit",
			"Chaos Papa",
			"Chaos Smasher",
		]);
		const dir = tempDir();
		cpSync(data.dir, dir, { recursive: true });
		const copy = new ExtractedData(dir);
		const drawn = await writeArtFiles(copy);
		const records = [...names].map((name) => {
			const variants = [...bases.keys()]
				.filter((character) => english(character) === name)
				.map((character) => ({ character }));
			expect(variants.length).toBeGreaterThan(0);
			return draft("boss", name, { spawns: [], variants });
		});
		linkEntityArt(copy, drawn, records);
		for (const record of records) {
			const files = record.art?.icon?.files ?? {};
			expect(Object.keys(files).sort()).toEqual(["256", "96"]);
			const [character] = (
				record.data as { variants: { character: string }[] }
			).variants.map((v) => v.character);
			expect(
				drawn.sprites[spriteKey("icon", bases.get(character ?? "")?.icon ?? "")]
					?.files
			).toEqual(files);
			expect(bases.get(character ?? "")?.baseIcon).toBeDefined();
		}
	});
});

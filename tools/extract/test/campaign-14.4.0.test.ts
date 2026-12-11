import { describe, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import type {
	CampaignAreaPlacement,
	CampaignData,
} from "@mocodb/game-data/entity";
import {
	distanceToShape,
	ringsBox,
	signedArea,
} from "@mocodb/game-data/geometry/ring";

import { buildImport } from "../src/import/build";
import { groundFromLayout } from "../src/import/key-swatches";
import { ExtractedData } from "../src/import/load";
import { withoutLooseGround } from "../src/import/loose-ground";
import { fixture, tempDir } from "./helpers";

/*
 * The campaign of the real 14.4.0 extract (fixtures/campaign-14.4.0: worlds/6.json,
 * the 11 maps' size, teleport gates, travel steps and layout images, their
 * battle_scenes rows and names), run through the real import.
 */

const TABLES = ["characters", "gear", "questlines", "skills", "zones"];

function realExtract(): ExtractedData {
	const dir = tempDir();
	cpSync(fixture("campaign-14.4.0"), dir, { recursive: true });
	mkdirSync(join(dir, "tables", "csv_logic"), { recursive: true });
	for (const name of TABLES) {
		const path = join(dir, "tables", "csv_logic", `${name}.json`);
		if (!existsSync(path)) {
			writeFileSync(path, "[]");
		}
	}
	return new ExtractedData(dir);
}

const data = realExtract();
const { entities } = buildImport(data);
const campaign = entities.find((e) => e.kind === "campaign");
if (!campaign) {
	throw new Error("the import built no campaign");
}
const campaignData = campaign.data as CampaignData;
const nameOf = (placement: CampaignAreaPlacement): string | undefined =>
	entities.find((e) => e.kind === "area" && e.key === placement.area.key)?.name;
const byCode = (code: number): CampaignAreaPlacement => {
	const found = campaignData.areas.find((area) => area.code === code);
	if (!found) {
		throw new Error(`no area ${code}`);
	}
	return found;
};

describe("campaign of 14.4.0", () => {
	test("every area with the game's number and name", () => {
		expect(campaign.name).toBe("Dragonling World");
		expect(campaignData.areas.map((area) => [area.code, nameOf(area)])).toEqual(
			[
				[1, "Landing Zone"],
				[2, "Temple's Edge"],
				[3, "Overgrown Ruins"],
				[4, "Tangled Tunnels"],
				[5, "Sanctum Gardens"],
				[6, "Hall Of Idols"],
				[7, "Temple Interior"],
				[8, "Corrupt Spirit Chamber"],
				[9, "Ancestral Flame"],
				[10, "Chamber Of Vapor"],
				[11, "Cave Of Spirits"],
			]
		);
	});

	test("story order and roles follow the travel steps: three in-between areas and the final one", () => {
		const story = [...campaignData.areas]
			.sort((a, b) => (a.story?.order ?? 0) - (b.story?.order ?? 0))
			.map((area) => [area.story?.order, area.area.key, area.story?.role]);
		expect(story).toEqual([
			[1, "c01_m01_w01_oa_ShrineVillage", "main"],
			[2, "c01_m02_w01_oa_JungleLostTemple", "main"],
			[3, "c01_m02b_w01_oa_SpiritTemple", "between"],
			[4, "c01_m03_w01_oa_OvergrownRuins", "main"],
			[5, "c01_m03b_w01_oa_ClayPowder", "between"],
			[6, "c01_m04_w01_oa_SummoningGrounds", "main"],
			[7, "c01_m04b_w01_oa_SummoningGrounds", "between"],
			[8, "c01_m05_w01_oa_SanctumGardens", "main"],
			[9, "c01_m06_w01_oa_CeremonialSquare", "main"],
			[10, "c01_m07_w01_oa_CaveOfSpirits", "main"],
			[11, "c01_m07b_w01_oa_PorousCave", "final"],
		]);
	});

	test("each area has its ground: the layout image's tiles without loose ground, a label point inside", () => {
		for (const area of campaignData.areas) {
			const { ground } = area;
			expect(ground).toBeDefined();
			if (!ground) {
				continue;
			}
			const map = data.map(area.area.key);
			const image = map ? data.mapImage(map.name) : undefined;
			const png = map && image ? withoutLooseGround(image, map, 4) : undefined;
			const grid = png
				? groundFromLayout(png, area.width, area.height, 4)
				: undefined;
			const tiles = grid?.ground.reduce((sum, tile) => sum + tile, 0);
			expect(ground.tiles).toBe(tiles as number);
			expect(distanceToShape(ground.label, ground.rings)).toBeGreaterThan(5);
			expect(ground.room).toBeGreaterThan(5);
			const box = ringsBox(ground.rings);
			expect(box?.minX).toBeGreaterThanOrEqual(0);
			expect(box?.minY).toBeGreaterThanOrEqual(0);
			expect(box?.maxX).toBeLessThanOrEqual(area.width);
			expect(box?.maxY).toBeLessThanOrEqual(area.height);
		}
	});

	test("Landing Zone's loose strip (3 by 19 tiles at x 36 to 39, nothing on it) is not part of its ground", () => {
		const { ground } = byCode(1);
		const outer = (ground?.rings ?? []).filter((ring) => signedArea(ring) > 0);
		expect(outer).toHaveLength(1);
		expect(ringsBox(outer)?.maxY).toBeLessThan(76);
		const map = data.map("c01_m01_w01_oa_ShrineVillage");
		const image = map ? data.mapImage(map.name) : undefined;
		const raw = image ? groundFromLayout(image, 184, 128, 4) : undefined;
		const rawTiles = raw?.ground.reduce((sum, tile) => sum + tile, 0) ?? 0;
		expect(ground?.tiles).toBe(rawTiles - 57);
	});

	test("layout: worlds json y counts up, the map's own size wins (c01_m03b is 52x100, not 52x82)", () => {
		expect(byCode(1)).toMatchObject({ worldX: -186, worldY: -345 });
		expect(byCode(11)).toMatchObject({ worldX: 90, worldY: 33 });
		expect(byCode(8)).toMatchObject({
			height: 100,
			width: 52,
			worldX: 212,
			worldY: -186,
		});
	});

	test("each link joins its closest gate pair, at most 40.3 tiles apart on the layout", () => {
		expect(campaignData.links).toHaveLength(11);
		const at = (key: string) =>
			campaignData.areas.find((area) => area.area.key === key);
		const gaps = campaignData.links.map((link) => {
			const a = at(link.from.key);
			const b = at(link.to.key);
			if (!(a && b && link.gates)) {
				throw new Error(`link ${link.from.key} has no gates`);
			}
			const [p, q] = link.gates;
			return Math.hypot(
				a.worldX + p.x - (b.worldX + q.x),
				a.worldY + p.y - (b.worldY + q.y)
			);
		});
		expect(Math.max(...gaps)).toBeLessThan(40.4);
		expect(gaps.reduce((sum, gap) => sum + gap, 0)).toBeLessThan(141);
	});

	test("the game's name spot of every area is beside its own ground, nearer it than any other area's", () => {
		const onLayout = (area: CampaignAreaPlacement) =>
			(area.ground?.rings ?? []).map((ring) =>
				ring.map((value, i) =>
					i % 2 === 0 ? value + area.worldX : value + area.worldY
				)
			);
		for (const area of campaignData.areas) {
			const spot = area.nameSpot;
			if (!spot) {
				throw new Error(`area ${area.code} has no name spot`);
			}
			const point = { x: area.worldX + spot.x, y: area.worldY + spot.y };
			const own = -distanceToShape(point, onLayout(area));
			// Beside its area: off its ground.
			expect(own).toBeGreaterThan(0);
			// Corrupt Spirit Chamber (8), a 52 tile wide corridor, has its name 65
			// tiles to its right: 52.5 tiles off its ground, 50.7 off Overgrown Ruins'.
			for (const other of campaignData.areas) {
				if (other !== area && area.code !== 8) {
					expect(-distanceToShape(point, onLayout(other))).toBeGreaterThan(own);
				}
			}
		}
		// Landing Zone: middle (92, 64) plus (0, -20) read upwards.
		expect(byCode(1).nameSpot).toEqual({ x: 92, y: 84 });
	});
});

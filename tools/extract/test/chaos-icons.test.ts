import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import sharp from "sharp";

import { ART_DIR } from "../src/art/art-files";
import type { ArtManifest } from "../src/art/extract-art";
import { spriteKey } from "../src/art/wanted";
import { linkEntityArt } from "../src/import/art-links";
import {
	CHAOS_BADGE,
	chaosBases,
	chaosIcon,
	chaosIconBase,
	chaosIconId,
	chaosIconIds,
} from "../src/import/chaos";
import type { ExtractedData } from "../src/import/load";
import { draft } from "./art-link-fixtures";
import {
	BLUE,
	BRUTE_ICON,
	filesDir,
	pixel,
	RED,
	writeArtFiles,
	writeChaosData,
} from "./chaos-fixtures";
import { artFile } from "./helpers";

/* The made-up game of chaos-fixtures.ts. */

const BRUTE_CHAOS = `${BRUTE_ICON}+chaos`;

/** Writes art/manifest.json with the Brute horn icon and, if asked, the chaos sign. */
function writeManifest(data: ExtractedData, withBadge = true): void {
	const sprite = (role: "icon" | "ui", id: string, sizes: string[]) => ({
		[spriteKey(role, id)]: {
			files: Object.fromEntries(sizes.map((s) => [s, artFile(`${id}${s}`)])),
			height: 80,
			id,
			role,
			width: 80,
		},
	});
	const manifest: ArtManifest = {
		createdAt: "",
		failures: [],
		gameVersion: "1.0.0",
		maps: {},
		sprites: {
			...sprite("icon", BRUTE_ICON, ["96", "256"]),
			...(withBadge ? sprite("ui", CHAOS_BADGE, ["64", "128"]) : {}),
		},
		spritesWithoutPixels: [],
		tools: {},
	};
	mkdirSync(join(data.dir, ART_DIR), { recursive: true });
	writeFileSync(
		join(data.dir, ART_DIR, "manifest.json"),
		JSON.stringify(manifest)
	);
}

const chaosRecords = () => [
	draft("boss", "TID_CHAOS_BRUTE", {
		spawns: [],
		variants: [{ character: "ChaosBrute" }],
	}),
	draft("boss", "TID_CHAOS_GHOST", {
		spawns: [],
		variants: [{ character: "ChaosGhost" }],
	}),
	draft("monster", "TID_BRUTE", {
		spawns: [],
		variants: [{ character: "Brute" }],
	}),
];

describe("chaos base monsters", () => {
	const data = writeChaosData();

	test("the base shares the model; the base model beats a variant of it", () => {
		expect(chaosBases(data).get("ChaosBrute")).toEqual({
			base: "Brute",
			baseIcon: BRUTE_ICON,
			icon: BRUTE_CHAOS,
		});
	});

	test("a base without an icon, or no base, gives the sign alone", () => {
		expect(chaosBases(data).get("ChaosGhost")).toEqual({
			base: "Ghost",
			baseIcon: undefined,
			icon: CHAOS_BADGE,
		});
		expect(chaosBases(data).get("ChaosWisp")).toEqual({
			base: undefined,
			baseIcon: undefined,
			icon: CHAOS_BADGE,
		});
	});

	test("only chaos monsters have a chaos icon", () => {
		expect(chaosIcon(data, "Brute")).toBeUndefined();
		expect(chaosIcon(data, undefined)).toBeUndefined();
		expect(chaosIconIds(data)).toEqual([BRUTE_CHAOS, CHAOS_BADGE].sort());
		expect(chaosIconBase(chaosIconId(BRUTE_ICON))).toBe(BRUTE_ICON);
		expect(chaosIconBase(chaosIconId(undefined))).toBeUndefined();
	});
});

describe("chaos icons", () => {
	test("the sign sits in the lower right corner of the base icon", async () => {
		const data = writeChaosData();
		writeManifest(data);
		const manifest = await writeArtFiles(data);
		expect(manifest.failures).toEqual([]);
		const badged = manifest.sprites[spriteKey("icon", BRUTE_CHAOS)];
		expect(badged).toMatchObject({ height: 80, role: "icon", width: 80 });
		for (const size of [96, 256]) {
			const file = join(filesDir(data), badged?.files[String(size)] ?? "");
			// biome-ignore lint/performance/noAwaitInLoops: two files
			expect(await sharp(file).metadata()).toMatchObject({
				height: size,
				width: size,
			});
			const near = (a: { b: number; r: number }, b: { b: number; r: number }) =>
				Math.abs(a.r - b.r) < 24 && Math.abs(a.b - b.b) < 24;
			expect(near(await pixel(file, 2, 2), RED)).toBe(true);
			expect(near(await pixel(file, size - 4, size - 4), BLUE)).toBe(true);
		}
		const alone = manifest.sprites[spriteKey("icon", CHAOS_BADGE)];
		expect(Object.keys(alone?.files ?? {}).sort()).toEqual(["256", "96"]);
	});

	test("records link the chaos icon; other records keep their own", async () => {
		const data = writeChaosData();
		writeManifest(data);
		const manifest = await writeArtFiles(data);
		const records = chaosRecords();
		linkEntityArt(data, manifest, records);
		const [brute, ghost, plain] = records;
		const files = (id: string) =>
			manifest.sprites[spriteKey("icon", id)]?.files;
		expect(brute?.art?.icon?.files).toEqual(files(BRUTE_CHAOS));
		expect(ghost?.art?.icon?.files).toEqual(files(CHAOS_BADGE));
		expect(plain?.art?.icon?.files).toEqual(files(BRUTE_ICON));
	});

	test("a chaos icon that was not drawn falls back to the plain base icon", async () => {
		const data = writeChaosData();
		writeManifest(data);
		const manifest = await writeArtFiles(data);
		delete manifest.sprites[spriteKey("icon", BRUTE_CHAOS)];
		const records = chaosRecords().slice(0, 1);
		linkEntityArt(data, manifest, records);
		expect(records[0]?.art?.icon?.files).toEqual(
			manifest.sprites[spriteKey("icon", BRUTE_ICON)]?.files
		);
	});

	test("without the sign nothing is drawn and no record gets a broken icon", async () => {
		const data = writeChaosData();
		writeManifest(data, false);
		const manifest = await writeArtFiles(data);
		expect(manifest.failures).toEqual([
			{ error: "the chaos sign was not drawn", item: "chaos icons" },
		]);
		const records = chaosRecords().slice(0, 2);
		linkEntityArt(data, manifest, records);
		const [brute, ghost] = records;
		/* Chaos Brute keeps Brute's plain icon; Chaos Ghost has no picture. */
		expect(brute?.art?.icon?.files).toEqual(
			manifest.sprites[spriteKey("icon", BRUTE_ICON)]?.files
		);
		expect(ghost?.art).toBeUndefined();
	});
});

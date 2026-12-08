import { createHash } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { ART_DIR, ART_FILES_DIR } from "../src/art/art-files";
import { entry, writeExtract } from "./import-fixtures";

/*
 * A made-up game for the update job's tests: a few weapons, each with its
 * own name and icon. Nothing here comes from the real game.
 */

export interface GameOptions {
	/** Leave the art step's output out (art-drop brake). */
	noArt?: boolean;
	/** Changes the text of these weapons, so their content hash changes. */
	reworded?: string[];
	/** Unreadable files in the manifest (unreadable-growth brake). */
	unreadable?: number;
	/** Leaves out the gear table file (missing-table brake). */
	withoutGear?: boolean;
}

const fileName = (name: string, size: number): string =>
	`${createHash("sha256").update(`${name}-${size}`).digest("hex").slice(0, 20)}.webp`;

/** Writes the extracted data of one made-up version; returns its folder. */
export function writeGame(
	gameVersion: string,
	weapons: string[],
	options: GameOptions = {}
): string {
	const english: Record<string, string> = {};
	for (const name of weapons) {
		english[`TID_${name.toUpperCase()}`] = options.reworded?.includes(name)
			? `${name} Mk II`
			: name;
	}
	const data = writeExtract({
		english,
		failures: Array.from({ length: options.unreadable ?? 0 }, (_, i) => ({
			error: "fixture",
			file: `broken_${i}.bin`,
		})),
		gameVersion,
		tables: {
			gear: weapons.map((name) =>
				entry(name, {
					EstimatedXpLevel: 1,
					ForPlayer: true,
					IconAsset: `sc/ui.sc#icon_${name.toLowerCase()}`,
					TID: `TID_${name.toUpperCase()}`,
					Type: "Weapon",
				})
			),
			loot_profiles: [],
			resources: [],
		},
	});
	if (options.withoutGear) {
		rmSync(join(data.dir, "tables", "csv_logic", "gear.json"));
	}
	if (!options.noArt) {
		writeArt(data.dir, gameVersion, weapons);
	}
	return data.dir;
}

function writeArt(dir: string, gameVersion: string, weapons: string[]): void {
	const files = join(dir, ART_DIR, ART_FILES_DIR);
	mkdirSync(files, { recursive: true });
	const sprites: Record<string, unknown> = {};
	for (const name of weapons) {
		const id = `ui.sc#icon_${name.toLowerCase()}`;
		const variants = { "96": fileName(name, 96), "256": fileName(name, 256) };
		for (const file of Object.values(variants)) {
			writeFileSync(join(files, file), `picture of ${name}`);
		}
		sprites[`icon:${id}`] = {
			files: variants,
			height: 8,
			id,
			role: "icon",
			width: 8,
		};
	}
	writeFileSync(
		join(dir, ART_DIR, "manifest.json"),
		JSON.stringify({
			createdAt: "2026-12-05T00:00:00Z",
			failures: [],
			gameVersion,
			maps: {},
			sprites,
			spritesWithoutPixels: [],
			tools: {},
		})
	);
}

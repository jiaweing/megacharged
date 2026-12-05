import { existsSync } from "node:fs";
import { join } from "node:path";

import type { KindCounts } from "@mocodb/game-data/records";
import type { BrakeName, UpdateBrake } from "@mocodb/game-data/update";

import { LOOT_PROFILES, RESOURCES } from "../art/wanted";
import { CHARACTERS, ZONES } from "../import/characters";
import { GEAR, SKILLS } from "../import/creatures";
import { QUESTLINES } from "../import/quests";
import { BATTLE_SCENES } from "../import/scene-release";

/**
 * The brakes before anything is published. Each has a name a person can
 * override with `--accept <name>`; a tripped brake means no publish.
 */

/** Tables the import reads without a fallback. */
export const REQUIRED_TABLES = [
	BATTLE_SCENES,
	CHARACTERS,
	GEAR,
	LOOT_PROFILES,
	QUESTLINES,
	RESOURCES,
	SKILLS,
	ZONES,
] as const;
/** A kind may not shrink below this share of the live version. */
export const KEEP_SHARE = 0.7;
/** Unreadable game files may grow by at most this many over the live version. */
export const MAX_NEW_UNREADABLE = 5;

export interface BrakeFigures {
	counts: KindCounts;
	pictures: number;
	releasedCounts: KindCounts;
	unreadable: number;
}

export interface BrakeInput extends BrakeFigures {
	hasArtManifest: boolean;
	live?: BrakeFigures;
	missingTables: string[];
}

export const missingTables = (dataDir: string): string[] =>
	REQUIRED_TABLES.filter(
		(name) => !existsSync(join(dataDir, "tables", `${name}.json`))
	);

/** Kinds whose count fell below KEEP_SHARE of the live count. */
function drops(label: string, now: KindCounts, live: KindCounts): string[] {
	return Object.entries(live)
		.filter(([kind, before]) => {
			const after = now[kind as keyof KindCounts] ?? 0;
			return (before ?? 0) > 0 && after < KEEP_SHARE * (before ?? 0);
		})
		.map(
			([kind, before]) =>
				`${label} ${kind}: ${now[kind as keyof KindCounts] ?? 0} (live ${before})`
		);
}

function problems(input: BrakeInput): [BrakeName, string][] {
	const found: [BrakeName, string][] = [];
	if (input.missingTables.length > 0) {
		found.push([
			"missing-table",
			`required tables missing: ${input.missingTables.join(", ")}`,
		]);
	}
	const { live } = input;
	if (live) {
		const fewer = [
			...drops("records", input.counts, live.counts),
			...drops("released", input.releasedCounts, live.releasedCounts),
		];
		if (fewer.length > 0) {
			found.push([
				"record-drop",
				`below ${KEEP_SHARE * 100}% of the live version: ${fewer.join("; ")}`,
			]);
		}
		if (input.unreadable > live.unreadable + MAX_NEW_UNREADABLE) {
			found.push([
				"unreadable-growth",
				`${input.unreadable} unreadable game files (live ${live.unreadable}, at most ${MAX_NEW_UNREADABLE} more allowed)`,
			]);
		}
	}
	if (!input.hasArtManifest) {
		found.push(["art-drop", "no art manifest (art/manifest.json)"]);
	} else if (live && input.pictures < KEEP_SHARE * live.pictures) {
		found.push([
			"art-drop",
			`${input.pictures} pictures, below ${KEEP_SHARE * 100}% of the live version's ${live.pictures}`,
		]);
	}
	return found;
}

/** Every brake that applies, marked accepted when a person overrode it. */
export const evaluateBrakes = (
	input: BrakeInput,
	accepted: readonly BrakeName[]
): UpdateBrake[] =>
	problems(input).map(([name, message]) => ({
		accepted: accepted.includes(name),
		message,
		name,
	}));

export const trippedBrakes = (brakes: UpdateBrake[]): UpdateBrake[] =>
	brakes.filter((brake) => !brake.accepted);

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

/**
 * Figures of a build or of the live version. Counts and pictures are
 * undefined when the records could not be built (a required table is
 * missing); `unreadable` is undefined for a live version imported before
 * the count was kept (no baseline). A brake without its figures is skipped
 * and named in brakeNotes.
 */
export interface BrakeFigures {
	counts?: KindCounts;
	pictures?: number;
	releasedCounts?: KindCounts;
	unreadable?: number;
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

function recordDrop(input: BrakeInput): string | undefined {
	const { live } = input;
	if (!(live?.counts && input.counts)) {
		return;
	}
	const fewer = [
		...drops("records", input.counts, live.counts),
		...drops("released", input.releasedCounts ?? {}, live.releasedCounts ?? {}),
	];
	return fewer.length > 0
		? `below ${KEEP_SHARE * 100}% of the live version: ${fewer.join("; ")}`
		: undefined;
}

function unreadableGrowth(input: BrakeInput): string | undefined {
	const before = input.live?.unreadable;
	if (before === undefined || input.unreadable === undefined) {
		return;
	}
	return input.unreadable > before + MAX_NEW_UNREADABLE
		? `${input.unreadable} unreadable game files (live ${before}, at most ${MAX_NEW_UNREADABLE} more allowed)`
		: undefined;
}

function artDrop(input: BrakeInput): string | undefined {
	if (!input.hasArtManifest) {
		return "no art manifest (art/manifest.json)";
	}
	const before = input.live?.pictures;
	if (before === undefined || input.pictures === undefined) {
		return;
	}
	return input.pictures < KEEP_SHARE * before
		? `${input.pictures} pictures, below ${KEEP_SHARE * 100}% of the live version's ${before}`
		: undefined;
}

function problems(input: BrakeInput): [BrakeName, string][] {
	const found: [BrakeName, string | undefined][] = [
		[
			"missing-table",
			input.missingTables.length > 0
				? `required tables missing: ${input.missingTables.join(", ")}`
				: undefined,
		],
		["record-drop", recordDrop(input)],
		["unreadable-growth", unreadableGrowth(input)],
		["art-drop", artDrop(input)],
	];
	return found.filter(
		(item): item is [BrakeName, string] => item[1] !== undefined
	);
}

/** The brakes that could not be checked against a live version, and why. */
export function brakeNotes(input: BrakeInput): string[] {
	const { live } = input;
	if (!live) {
		return [];
	}
	const notes: string[] = [];
	if (input.counts === undefined) {
		notes.push(
			"record-drop and the art-drop picture count not checked: the records cannot be built while a required table is missing"
		);
	}
	if (live.unreadable === undefined) {
		notes.push(
			"unreadable-growth not checked: the live version has no unreadable file count (no baseline)"
		);
	}
	return notes;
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

import type { EntityRef } from "./entity";
import type { SceneKind } from "./kinds";

/**
 * Time and score targets the game files set for a rift or dojo: the goals a
 * run is measured against, as mocodb's own data. They are fields of the
 * record (`data.targets`), so a change to one shows in the record's history
 * and on the patch pages like any other field. Where each one comes from is
 * in tools/extract/README.md, "Targets".
 */

/** "score": points to reach in one run. "time": clear the run within this many seconds. */
export type TargetMeasure = "score" | "time";

export interface Target {
	/** 1 for the game's first goal of this measure, then in the game's order. */
	goal: number;
	measure: TargetMeasure;
	/** Table and column the value is copied from, for example "battle_scenes.ScoreTreshold2". */
	source: string;
	/** Points for a score goal, seconds for a time goal. */
	value: number;
	/**
	 * A dojo time goal counts for one weapon's mastery (the game's
	 * MASTERY - WEAPON DOJO events): the English name of that weapon
	 * (battle_kits.TID).
	 */
	weapon?: string;
}

export const TARGET_MEASURES = [
	"score",
	"time",
] as const satisfies readonly TargetMeasure[];

/** Kinds that can carry targets: the scenes a run is played in. */
export const TARGET_KINDS = [
	"rift",
	"dojo",
] as const satisfies readonly SceneKind[];

export type TargetKind = (typeof TARGET_KINDS)[number];

export const isTargetKind = (value: string): value is TargetKind =>
	(TARGET_KINDS as readonly string[]).includes(value);

/** Labels of a measure: its column head and the unit after a value. */
export const MEASURE_INFO: Record<
	TargetMeasure,
	{ label: string; unit: string }
> = {
	score: { label: "Score goal", unit: "points" },
	time: { label: "Time goal", unit: "seconds" },
};

const isMeasure = (value: unknown): value is TargetMeasure =>
	(TARGET_MEASURES as readonly unknown[]).includes(value);

/** True for a value in the shape of a stored target (a goal of a measure with its number). */
export function isTarget(value: unknown): value is Target {
	if (typeof value !== "object" || value === null) {
		return false;
	}
	const { goal, measure, value: number } = value as Record<string, unknown>;
	return (
		isMeasure(measure) && typeof goal === "number" && typeof number === "number"
	);
}

/**
 * What tells one target of a record from the others across versions: its
 * measure and goal number ("score:3"). The version history matches targets by
 * it, so "Score goal 3" stays itself when the list order changes.
 */
export const targetIdentity = (target: Pick<Target, "goal" | "measure">) =>
	`${target.measure}:${target.goal}`;

const IDENTITY = /^(score|time):(\d+)$/;

/** The measure and goal of a target identity, or undefined for any other text. */
export function parseTargetIdentity(
	id: string
): Pick<Target, "goal" | "measure"> | undefined {
	const match = IDENTITY.exec(id);
	const measure = match?.[1];
	return isMeasure(measure) ? { goal: Number(match?.[2]), measure } : undefined;
}

/** The targets of one measure, goal 1 first. */
export const targetsOf = (
	targets: readonly Target[],
	measure: TargetMeasure
): Target[] =>
	targets
		.filter((target) => target.measure === measure)
		.sort((a, b) => a.goal - b.goal);

/** The hardest goal of a measure: the highest score or the shortest time. */
export function hardestTarget(
	targets: readonly Target[],
	measure: TargetMeasure
): Target | undefined {
	const list = targetsOf(targets, measure);
	if (list.length === 0) {
		return;
	}
	return list.reduce((best, target) => {
		const harder =
			measure === "score"
				? target.value > best.value
				: target.value < best.value;
		return harder ? target : best;
	});
}

const SECONDS_PER_MINUTE = 60;

/** A time goal as a player reads it: "1:10" for 70 seconds, "0:25" for 25. */
export const clockTime = (seconds: number): string => {
	const minutes = Math.floor(seconds / SECONDS_PER_MINUTE);
	const rest = seconds % SECONDS_PER_MINUTE;
	return `${minutes}:${String(rest).padStart(2, "0")}`;
};

const points = new Intl.NumberFormat("en");

/** A goal's value as a player reads it: "1,200 points", or "1:10" for a time. */
export const targetValue = (target: Target): string =>
	target.measure === "score"
		? `${points.format(target.value)} ${MEASURE_INFO.score.unit}`
		: clockTime(target.value);

/** A goal's name: "Score goal 2", "Time goal 1". */
export const targetLabel = (target: Target): string =>
	`${MEASURE_INFO[target.measure].label} ${target.goal}`;

/** The weapons whose mastery a place's time goals count for, in order, once each. */
export const targetWeapons = (targets: readonly Target[]): string[] => [
	...new Set(
		targets.flatMap((target) => (target.weapon ? [target.weapon] : []))
	),
];

/** One place with targets in GET /api/targets. Released records only. */
export interface TargetPlace {
	key: string;
	kind: TargetKind;
	name: string;
	slug: string;
	targets: Target[];
	/** `TimeInSeconds` of the scene, the run's time limit, when the data has it. */
	timeLimit?: number;
	variant?: string;
	/** The world the scene plays in (battle_scenes.WorldType), when it is released. */
	world?: EntityRef & { name: string; slug: string };
}

/** GET /api/targets */
export interface TargetList {
	/** The game version the targets come from; absent when no version is live. */
	gameVersion?: string;
	/** Places with at least one target, by kind, then world, then name. */
	places: TargetPlace[];
}

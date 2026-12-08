import type {
	CampaignAreaPlacement,
	CampaignAreaRole,
	CampaignAreaStory,
} from "@mocodb/game-data/entity";
import type { Point } from "@mocodb/game-data/geometry/ring";

import type { CampaignOpenArea, MapSize } from "./campaign-layout";
import type { ExtractedMap } from "./load";

/**
 * What the game data says about a campaign beyond each area's box: the story
 * order and role of every area, where the game writes each area's name, and
 * which teleport gates a link of the campaign joins. Pure.
 */

/** A map code with a letter after its number (c01_m02b): a part of map 2, the "b" map. */
const PART_MAP_CODE = /^c\d+_m\d+[a-z]/i;
/** The prefab of a working teleport gate (pf_teleport_gate_coming_soon is a shut one). */
const TELEPORT_GATE = "pf_teleport_gate";

const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * The scenes a map's main quest steps travel to, in step order: map scripts
 * that are objects carry `mainQuestSteps`, a list of steps, each a list of
 * actions; an action with `travelToArea` sends the player to that scene.
 */
export function travelTargets(map: ExtractedMap): string[] {
	const listOf = (value: unknown): unknown[] =>
		Array.isArray(value) ? value : [];
	return map.scripts
		.flatMap((script) => listOf(isRecord(script) && script.mainQuestSteps))
		.flatMap(listOf)
		.map((action) => (isRecord(action) ? action.travelToArea : undefined))
		.filter(
			(target): target is string => typeof target === "string" && target !== ""
		);
}

/**
 * Story order and role of each area of a campaign, by scene, following the
 * travel steps from the one area no other area's steps travel to. An area the
 * walk does not reach (no steps lead to it, or the steps branch) gets none.
 */
export function campaignStory(
	areas: readonly CampaignOpenArea[],
	mapOf: (area: CampaignOpenArea) => ExtractedMap | undefined
): Map<string, CampaignAreaStory> {
	const byScene = new Map(
		areas.map((area) => [area.scene.toLowerCase(), area])
	);
	const next = new Map<string, string[]>();
	const reached = new Set<string>();
	for (const area of areas) {
		const map = mapOf(area);
		const own = area.scene.toLowerCase();
		const targets = [
			...new Set((map ? travelTargets(map) : []).map((t) => t.toLowerCase())),
		].filter((target) => target !== own && byScene.has(target));
		next.set(own, targets);
		for (const target of targets) {
			reached.add(target);
		}
	}
	const starts = areas.filter(
		(area) =>
			!reached.has(area.scene.toLowerCase()) &&
			(next.get(area.scene.toLowerCase())?.length ?? 0) > 0
	);
	const story = new Map<string, CampaignAreaStory>();
	const [start] = starts;
	if (!start || starts.length > 1) {
		return story;
	}
	const chain: string[] = [];
	let at: string | undefined = start.scene.toLowerCase();
	while (at && !chain.includes(at)) {
		chain.push(at);
		const targets: string[] = next.get(at) ?? [];
		at = targets.length === 1 ? targets[0] : undefined;
		if (targets.length > 1) {
			// A branch: the order past it is not one line.
			break;
		}
	}
	const lastTargets = next.get(chain.at(-1) ?? "") ?? [];
	chain.forEach((scene, i) => {
		const area = byScene.get(scene);
		if (!area) {
			return;
		}
		const isLast = i === chain.length - 1 && lastTargets.length === 0;
		const inside = i > 0 && i < chain.length - 1;
		let role: CampaignAreaRole = "main";
		if (isLast) {
			role = "final";
		} else if (inside && PART_MAP_CODE.test(area.scene)) {
			role = "between";
		}
		story.set(area.scene, { order: i + 1, role });
	});
	return story;
}

/** The worlds json fields of an area's name spot, which the loader does not type. */
interface NameOffsets {
	nameOffsetX?: unknown;
	nameOffsetY?: unknown;
}

/**
 * Where the game writes an area's name, in tiles of its map (y down): the
 * middle of the area plus `nameOffsetX` right and `nameOffsetY` up, as the
 * worlds json counts y upwards. Undefined without both offsets.
 */
export function nameSpot(
	area: CampaignOpenArea & NameOffsets,
	size: MapSize
): Point | undefined {
	const { nameOffsetX: dx, nameOffsetY: dy } = area;
	if (typeof dx !== "number" || typeof dy !== "number") {
		return;
	}
	return { x: size.width / 2 + dx, y: size.height / 2 - dy };
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

const gatesOf = (map: ExtractedMap | undefined): Point[] =>
	(map?.prefabs ?? [])
		.filter((prefab) => prefab.name === TELEPORT_GATE)
		.map((prefab) => ({ x: round2(prefab.x), y: round2(prefab.y) }));

/**
 * The two gates a teleport link joins: of every gate pair of the two maps,
 * the one closest together on the campaign layout. In tiles of each area's own
 * map, [from, to]; undefined when either map has no working gate.
 */
export function linkGates(
	from: { map?: ExtractedMap; placement: CampaignAreaPlacement },
	to: { map?: ExtractedMap; placement: CampaignAreaPlacement }
): [Point, Point] | undefined {
	let best: { d: number; pair: [Point, Point] } | undefined;
	for (const a of gatesOf(from.map)) {
		for (const b of gatesOf(to.map)) {
			const d = Math.hypot(
				from.placement.worldX + a.x - (to.placement.worldX + b.x),
				from.placement.worldY + a.y - (to.placement.worldY + b.y)
			);
			if (!best || d < best.d) {
				best = { d, pair: [a, b] };
			}
		}
	}
	return best?.pair;
}

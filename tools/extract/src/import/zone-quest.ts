import type { Stat } from "@mocodb/game-data/entity";
import type { Ring } from "@mocodb/game-data/geometry/ring";
import { displayName, plainGameText } from "@mocodb/game-data/text";
import type { MapZone } from "@mocodb/game-data/zone";

import type { ExtractedData, ExtractedMap } from "./load";
import { type ScriptStep, scriptSteps } from "./quest-script";
import { QuestText } from "./quest-text";
import { QUESTLINES } from "./quests";
import { type ZoneFields, zoneFromCircle, zoneFromRings } from "./zone-shape";

/**
 * Quest regions: a resource objective of a quest step names the region where
 * its monsters or items are, as `area` [centre x, centre y, size] and in some
 * scripts also as an `areaPolygon` outline.
 *
 * The polygon is the shape as drawn. Without one, the region is the circle of
 * `area`: its centre tile, and half the size as the radius. The size is the
 * region's width: the near round polygons of 14.4.0 have the area of a circle
 * of half the size (Overgrown Ruins, size 50: 24.8 and 27.5 tiles).
 */

interface AreaObjective {
	amount?: number;
	area?: unknown;
	areaPolygon?: unknown;
	resource?: string;
	type?: string;
}

const isPoint = (value: unknown): value is [number, number] =>
	Array.isArray(value) &&
	value.length === 2 &&
	value.every((n) => typeof n === "number" && Number.isFinite(n));

/** The polygon of an objective as one flat ring, when it has three points or more. */
function polygonRing(value: unknown): Ring | undefined {
	if (!Array.isArray(value)) {
		return;
	}
	const points = value.filter(isPoint);
	return points.length >= 3 ? points.flat() : undefined;
}

/** `area` as centre and size, when it holds three numbers. */
function areaOf(
	value: unknown
): { size: number; x: number; y: number } | undefined {
	if (
		!(
			Array.isArray(value) &&
			value.length === 3 &&
			value.every((n) => typeof n === "number" && Number.isFinite(n))
		)
	) {
		return;
	}
	const [x, y, size] = value as [number, number, number];
	return { size, x, y };
}

/** The step's own words: its journal line, else its active or call text, filled in. */
function stepText(
	data: ExtractedData,
	text: QuestText,
	step: ScriptStep
): string | undefined {
	const words = [step.journalMsg, step.activeMsg, step.msg]
		.map((tid) => data.text(tid))
		.find(Boolean);
	return words
		? plainGameText(text.fill(words, step.objectives ?? []))
		: undefined;
}

function questFields(
	data: ExtractedData,
	text: QuestText,
	step: ScriptStep,
	objective: AreaObjective,
	id: string
): ZoneFields | undefined {
	const row = step.questline
		? data.table(QUESTLINES).row(step.questline)
		: undefined;
	const questName = data.text(row?.TID);
	const words = stepText(data, text, step);
	const label = questName ? displayName(questName) : words;
	if (!label) {
		return;
	}
	const stats: Stat[] = [];
	if (words) {
		stats.push({
			label: "Quest step",
			source: "map script quests",
			value: words,
		});
	}
	stats.push({
		label: "Objective",
		source: "map script quests.objectives",
		value: text.objective(
			{
				amount: objective.amount,
				resource: objective.resource,
				type: objective.type,
			},
			undefined
		),
	});
	return {
		id,
		kind: "questArea",
		label,
		nameKey: questName ? String(row?.TID) : undefined,
		ref:
			row && step.questline
				? { key: step.questline, kind: "questline" }
				: undefined,
		source: objective.areaPolygon
			? "map script quests.objectives.areaPolygon"
			: "map script quests.objectives.area (centre x, y and width)",
		stats,
	};
}

/** Every quest region of a map, in script order. */
export function questAreaZones(
	data: ExtractedData,
	map: ExtractedMap
): MapZone[] {
	const text = new QuestText(data);
	const zones: MapZone[] = [];
	for (const step of scriptSteps(map)) {
		for (const objective of (step.objectives ?? []) as AreaObjective[]) {
			const area = areaOf(objective.area);
			const ring = polygonRing(objective.areaPolygon);
			if (!(area || ring)) {
				continue;
			}
			const fields = questFields(
				data,
				text,
				step,
				objective,
				`quest${zones.length}`
			);
			if (!fields) {
				continue;
			}
			let zone: MapZone | undefined;
			if (ring) {
				zone = zoneFromRings([ring], fields);
			} else if (area) {
				zone = zoneFromCircle(
					{ radius: area.size / 2, x: area.x + 0.5, y: area.y + 0.5 },
					fields
				);
			}
			if (zone) {
				zones.push(zone);
			}
		}
	}
	return zones;
}

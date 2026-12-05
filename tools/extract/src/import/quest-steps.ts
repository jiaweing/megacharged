import type { EntityRef, MapMarker } from "@mocodb/game-data/entity";
import type {
	QuestlineObjective,
	QuestlineReward,
	QuestlineStep,
} from "@mocodb/game-data/questline";
import type { QuestPlace } from "@mocodb/game-data/story-quest";

import { defined } from "./entity-factory";
import type { ExtractedData, ExtractedMap } from "./load";
import type { ScriptObjective, ScriptReward, ScriptStep } from "./quest-script";
import type { QuestText } from "./quest-text";

/** Objective types whose `code` is the code of a prefab on the map. */
const PREFAB_OBJECTIVES = new Set(["meet", "talk", "unlock"]);

/** What the steps of one map script link to. */
export interface MapQuestContext {
	data: ExtractedData;
	/** Gear and upgrade core records by key, for reward links. */
	gear: Map<string, EntityRef>;
	map: ExtractedMap;
	/** Markers of the map, by id, from the place's area record. */
	markers: Map<string, MapMarker>;
	/** The area, rift or dojo record of the map, when there is one. */
	place?: QuestPlace;
	text: QuestText;
}

const at = (x: number | undefined, y: number | undefined) =>
	typeof x === "number" && typeof y === "number" ? { x, y } : {};

/** The marker id, name and position of a prefab or encounter objective. */
function located(
	ctx: MapQuestContext,
	objective: ScriptObjective
): Pick<QuestlineObjective, "markerId" | "name" | "x" | "y"> {
	if (objective.type === "resource") {
		const [x, y] = objective.area ?? [];
		return {
			name: ctx.text.resourceEnglish(objective.resource),
			...at(x, y),
		};
	}
	if (objective.type === "encounter") {
		const marker = ctx.markers.get(`e${objective.code}`);
		return marker ? { markerId: marker.id, ...at(marker.x, marker.y) } : {};
	}
	if (!PREFAB_OBJECTIVES.has(objective.type ?? "")) {
		return {};
	}
	const index = ctx.map.prefabs.findIndex(
		(candidate) => candidate.code === objective.code
	);
	const prefab = ctx.map.prefabs[index];
	if (!prefab) {
		return {};
	}
	const marker = ctx.markers.get(`p${index}`);
	return {
		markerId: marker?.id,
		name: ctx.text.npcName(prefab.name),
		...at(marker?.x ?? prefab.x, marker?.y ?? prefab.y),
	};
}

function objectiveOf(
	ctx: MapQuestContext,
	objective: ScriptObjective
): QuestlineObjective {
	const prefab = ctx.map.prefabs.find(
		(candidate) => candidate.code === objective.code
	);
	return defined({
		amount: objective.type === "resource" ? objective.amount : undefined,
		...located(ctx, objective),
		text: ctx.text.objective(objective, prefab?.name),
		type: objective.type ?? "",
	});
}

function rewardOf(
	ctx: MapQuestContext,
	reward: ScriptReward | undefined
): QuestlineReward | undefined {
	const text = reward ? ctx.text.reward(reward) : undefined;
	if (!(reward && text)) {
		return;
	}
	const id = reward.resource ?? reward.mount ?? reward.weapon;
	return defined({
		amount: reward.amount || undefined,
		ref: id ? ctx.gear.get(id) : undefined,
		text,
		type: reward.type ?? "",
	});
}

/** The TID whose English text a step shows: its journal, else active, else call text. */
const textKey = (ctx: MapQuestContext, step: ScriptStep): string | undefined =>
	[step.journalMsg, step.activeMsg, step.msg].find((tid) =>
		Boolean(ctx.data.text(tid))
	);

/**
 * One quest step of a map script, or undefined when it has no English text
 * (such steps were never shown). `key` is the step's text key; the caller
 * makes it unique within the questline.
 */
export function questStep(
	ctx: MapQuestContext,
	step: ScriptStep
): QuestlineStep | undefined {
	const key = textKey(ctx, step);
	const text = ctx.data.text(key);
	if (!(key && text)) {
		return;
	}
	const objectives = step.objectives ?? [];
	return defined({
		key,
		objectives: objectives.map((objective) => objectiveOf(ctx, objective)),
		place: ctx.place,
		reward: rewardOf(ctx, step.reward),
		text: ctx.text.fill(text, objectives),
	});
}

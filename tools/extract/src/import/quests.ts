import type {
	EntityRef,
	QuestlineData,
	QuestStep,
} from "@mocodb/game-data/entity";
import { displayName } from "@mocodb/game-data/text";
import { GEAR } from "./creatures";
import { type DraftEntity, draftEntity, refKey } from "./entity-factory";
import { type ExtractedData, type ExtractedMap, str } from "./load";
import { sceneKind } from "./scene-kind";
import { BATTLE_SCENES, sceneMapName } from "./scene-release";

export const QUESTLINES = "csv_logic/questlines";
const RESOURCES = "csv_logic/resources";
const QUEST_PREFAB_PREFIX = /^pf_(quest_)?/;

interface Objective {
	amount?: number;
	code?: number;
	resource?: string;
	type?: string;
}
interface Reward {
	amount?: number;
	mount?: string;
	resource?: string;
	skill?: number;
	type?: string;
	weapon?: string;
}
interface ScriptStep {
	activeMsg?: string;
	journalMsg?: string;
	msg?: string;
	objectives?: Objective[];
	questline?: string;
	reward?: Reward;
	type?: string;
}

const scriptSteps = (map: ExtractedMap): ScriptStep[] =>
	map.scripts.flatMap((script) =>
		Array.isArray(script) ? (script as ScriptStep[]) : []
	);

class QuestText {
	private readonly data: ExtractedData;
	private readonly map: ExtractedMap;

	constructor(data: ExtractedData, map: ExtractedMap) {
		this.data = data;
		this.map = map;
	}

	private resourceName(resource: string | undefined): string {
		return displayName(
			this.data.text(this.data.table(RESOURCES).row(resource)?.TID) ??
				resource ??
				""
		);
	}

	private gearName(name: string | undefined): string {
		return displayName(
			this.data.text(this.data.table(GEAR).row(name)?.TID) ?? name ?? ""
		);
	}

	objective(objective: Objective): string {
		if (objective.type === "resource") {
			return `${objective.amount ?? 1} x ${this.resourceName(objective.resource)}`;
		}
		if (objective.type === "meet") {
			const prefab = this.map.prefabs.find(
				(candidate) => candidate.code === objective.code
			);
			return `Meet ${displayName((prefab?.name ?? String(objective.code)).replace(QUEST_PREFAB_PREFIX, "").replaceAll("_", " "))}`;
		}
		if (objective.type === "encounter") {
			return `Clear ${displayName(this.data.text("TID_MSL_ENCOUNTER_BANNER_NAME") ?? "encounter")} ${objective.code ?? ""}`.trim();
		}
		return displayName(objective.type ?? "");
	}

	reward(reward: Reward | undefined): string | undefined {
		if (!reward) {
			return;
		}
		if (reward.type === "xp" && reward.amount) {
			return `${reward.amount} XP`;
		}
		if (reward.type === "skillUnlock") {
			return `${this.gearName(reward.weapon)} skill ${reward.skill ?? ""}`.trim();
		}
		if (reward.type === "mount") {
			return this.gearName(reward.mount);
		}
		if (reward.type === "resource" && reward.amount) {
			return `${reward.amount} x ${this.resourceName(reward.resource)}`;
		}
	}

	step(step: ScriptStep): QuestStep | undefined {
		const text =
			this.data.text(step.journalMsg) ??
			this.data.text(step.activeMsg) ??
			this.data.text(step.msg);
		if (!text) {
			return;
		}
		return {
			objectives: (step.objectives ?? []).map((objective) =>
				this.objective(objective)
			),
			reward: this.reward(step.reward),
			text,
		};
	}
}

interface QuestlineSteps {
	maps: string[];
	steps: QuestStep[];
}

/** Reads every map once and groups the quest steps by questline name. */
function stepsByQuestline(data: ExtractedData): Map<string, QuestlineSteps> {
	const found = new Map<string, QuestlineSteps>();
	for (const mapName of data.manifest.maps) {
		const map = data.map(mapName);
		if (!map) {
			continue;
		}
		const text = new QuestText(data, map);
		for (const step of scriptSteps(map)) {
			if (step.type !== "quest" || !step.questline) {
				continue;
			}
			const entry = found.get(step.questline) ?? { maps: [], steps: [] };
			const built = text.step(step);
			if (built) {
				entry.steps.push(built);
			}
			if (!entry.maps.includes(mapName)) {
				entry.maps.push(mapName);
			}
			found.set(step.questline, entry);
		}
	}
	return found;
}

function areasByMap(data: ExtractedData): Map<string, EntityRef[]> {
	const byMap = new Map<string, EntityRef[]>();
	for (const entry of data.table(BATTLE_SCENES).entries) {
		const row = entry.rows[0] ?? {};
		const scene = sceneMapName(row);
		const kind = sceneKind(entry.name, row);
		if (scene && kind) {
			byMap.set(scene, [
				...(byMap.get(scene) ?? []),
				{ key: entry.name, kind },
			]);
		}
	}
	return byMap;
}

/** Questlines with their steps, read from the quest scripts inside the map files. */
export function buildQuestlines(
	data: ExtractedData,
	releasedAreas: Set<string>
): DraftEntity[] {
	const steps = stepsByQuestline(data);
	const mapAreas = areasByMap(data);
	const entities: DraftEntity[] = [];
	for (const entry of data.table(QUESTLINES).entries) {
		const found = steps.get(entry.name) ?? { maps: [], steps: [] };
		const areas = found.maps.flatMap((mapName) => mapAreas.get(mapName) ?? []);
		const shownAreas = areas.filter((area) => releasedAreas.has(refKey(area)));
		const row = entry.rows[0] ?? {};
		const name = data.text(row.TID);
		const released =
			Boolean(name) && found.steps.length > 0 && shownAreas.length > 0;
		const questData: QuestlineData = {
			area: shownAreas[0] ?? areas[0],
			steps: found.steps,
		};
		entities.push(
			draftEntity({
				data: questData,
				gameVersion: data.manifest.gameVersion,
				key: entry.name,
				keywords: found.steps.map((step) => step.text),
				kind: "questline",
				name: name ?? entry.name,
				nameKey: str(row.TID),
				refs: shownAreas.length > 0 ? shownAreas : areas,
				release: released
					? {
							released: true,
							rule: "quest steps in a released area's map script, has an English name",
						}
					: {
							released: false,
							rule: "hidden: no English name or no steps in a released area",
						},
				stats: [
					{
						label: "Steps",
						source: "map script quests",
						value: found.steps.length,
					},
				],
			})
		);
	}
	return entities;
}

import { columnLabel, displayName } from "@mocodb/game-data/text";

import { GEAR } from "./creatures";
import type { ExtractedData } from "./load";
import type { ScriptObjective, ScriptReward } from "./quest-script";

const RESOURCES = "csv_logic/resources";
const BATTLE_KITS = "csv_logic/battle_kits";
const QUEST_PREFAB_PREFIX = /^pf_(quest_)?/;
const QUEST_NPC_PREFAB = /^pf_quest_(.+)$/;
const COSMETIC_PREFIX = /^cos_/;
const AMOUNT = "<AMOUNT>";
const RESOURCE_NAME = "<RESOURCENAME>";

/** English texts by lower-case key, for the cosmetic keys the data writes in mixed case. */
const lowerCaseTexts = new WeakMap<ExtractedData, Map<string, string>>();

function textIgnoringCase(
	data: ExtractedData,
	key: string
): string | undefined {
	let texts = lowerCaseTexts.get(data);
	if (!texts) {
		texts = new Map(
			Object.entries(data.english).map(([tid, english]) => [
				tid.toLowerCase(),
				english,
			])
		);
		lowerCaseTexts.set(data, texts);
	}
	const text = texts.get(key.toLowerCase());
	return text && text.trim() !== "" ? text : undefined;
}

/**
 * The English words of quest steps. The one-line texts of objectives and of
 * the xp, resource, skillUnlock and mount rewards are the ones the plain
 * questline form has always shown; keep them as they are.
 */
export class QuestText {
	private readonly data: ExtractedData;

	constructor(data: ExtractedData) {
		this.data = data;
	}

	/** English name of a resources.csv row, when it has one. */
	resourceEnglish(resource: string | undefined): string | undefined {
		const text = this.data.text(this.data.table(RESOURCES).row(resource)?.TID);
		return text ? displayName(text) : undefined;
	}

	private resourceName(resource: string | undefined): string {
		return this.resourceEnglish(resource) ?? displayName(resource ?? "");
	}

	private gearName(name: string | undefined): string {
		return displayName(
			this.data.text(this.data.table(GEAR).row(name)?.TID) ?? name ?? ""
		);
	}

	/** "Chaos Fog", the game's name for an encounter, as the map legend shows it. */
	private fogName(): string {
		return displayName(
			this.data.text("TID_MSL_ENCOUNTER_BANNER_NAME") ?? "encounter"
		);
	}

	/**
	 * English name of a quest character from its pf_quest_<name> prefab:
	 * TID_QUEST_NPC_<NAME>, else TID_VISITOR_<NAME>_SHORT. Other prefabs
	 * (interaction points, props) have no name.
	 */
	npcName(prefab: string | undefined): string | undefined {
		const word = prefab?.match(QUEST_NPC_PREFAB)?.[1]?.toUpperCase();
		if (!word) {
			return;
		}
		const text =
			this.data.text(`TID_QUEST_NPC_${word}`) ??
			this.data.text(`TID_VISITOR_${word}_SHORT`);
		return text ? displayName(text) : undefined;
	}

	/** The objective as one line, as the plain questline form shows it. */
	objective(objective: ScriptObjective, prefab: string | undefined): string {
		if (objective.type === "resource") {
			return `${objective.amount ?? 1} x ${this.resourceName(objective.resource)}`;
		}
		if (objective.type === "meet") {
			return `Meet ${displayName((prefab ?? String(objective.code)).replace(QUEST_PREFAB_PREFIX, "").replaceAll("_", " "))}`;
		}
		if (objective.type === "encounter") {
			return `Clear ${this.fogName()} ${objective.code ?? ""}`.trim();
		}
		return displayName(objective.type ?? "");
	}

	/**
	 * The reward as one line, or undefined for an empty reward (a resource or
	 * xp reward of 0, as the scripts hold for steps without a reward).
	 */
	reward(reward: ScriptReward): string | undefined {
		const { amount, type } = reward;
		if (type === "xp") {
			return amount ? `${amount} XP` : undefined;
		}
		if (type === "resource") {
			return amount
				? `${amount} x ${this.resourceName(reward.resource)}`
				: undefined;
		}
		if (type === "skillUnlock") {
			return `${this.gearName(reward.weapon)} skill ${reward.skill ?? ""}`.trim();
		}
		if (type === "mount") {
			return this.gearName(reward.mount);
		}
		return this.newerReward(reward);
	}

	/**
	 * Lines of the reward types the plain form never showed. No English text
	 * names universal energy, so its line uses the data's type name.
	 */
	private newerReward(reward: ScriptReward): string | undefined {
		const { amount, type } = reward;
		if (type === "universalEnergy") {
			return amount ? `${amount} x ${columnLabel(type)}` : undefined;
		}
		if (type === "cosmetic") {
			const id = reward.cosmetic ?? "";
			const text =
				textIgnoringCase(this.data, `TID_${id.replace(COSMETIC_PREFIX, "")}`) ??
				textIgnoringCase(this.data, `TID_${id}`);
			return displayName(text ?? id) || undefined;
		}
		if (type === "weaponUnlock") {
			const id = reward.weapon ?? "";
			const text = this.data.text(
				this.data.optionalTable(BATTLE_KITS).row(id)?.TID
			);
			return displayName(text ?? id) || undefined;
		}
		if (type === "encounterUnlock") {
			return `${this.fogName()} ${reward.encounterCode ?? ""}`.trim();
		}
		return type ? columnLabel(type) : undefined;
	}

	/** A step text with <AMOUNT> and <RESOURCENAME> of its resource objective filled in. */
	fill(text: string, objectives: ScriptObjective[]): string {
		const resource = objectives.find(
			(objective) => objective.type === "resource"
		);
		if (!resource) {
			return text;
		}
		return text
			.replaceAll(AMOUNT, String(resource.amount ?? 1))
			.replaceAll(RESOURCE_NAME, this.resourceName(resource.resource));
	}
}

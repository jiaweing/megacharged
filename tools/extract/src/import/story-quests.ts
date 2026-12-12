import type { AreaData, EntityRef } from "@mocodb/game-data/entity";
import { isSceneKind } from "@mocodb/game-data/kinds";
import { isAllowlisted } from "@mocodb/game-data/release";
import {
	type QuestPlace,
	questPlaces,
	type StoryQuestData,
	type StoryQuestObjective,
	type StoryQuestStep,
} from "@mocodb/game-data/story-quest";
import { displayName, plainGameText } from "@mocodb/game-data/text";

import type { CsvRow } from "../csv";
import { characterLink } from "./characters";
import {
	type DraftEntity,
	defined,
	draftEntity,
	type Release,
	refKey,
	statsFrom,
} from "./entity-factory";
import { GEAR_RECORD_KINDS } from "./gear";
import { type ExtractedData, num, str } from "./load";
import { questDescText } from "./quest-desc";
import { type NamedItem, resolveSameNames } from "./same-names";

export const MAIN_QUESTS = "csv_logic/main_quests";
export const MAIN_QUEST_STEPS = "csv_logic/main_quest_steps";
export const MAIN_QUEST_STEP_QUESTS = "csv_logic/main_quest_step_quests";

const CREATURE_KINDS = new Set(["monster", "boss", "event", "friendly"]);
const QUEST_STAT_COLUMNS = ["XpLevelReq", "Season"] as const;
const QUEST_STAT_LABELS = { XpLevelReq: "XP level needed" } as const;

/** What the quest rows can link to, read from the records built before them. */
interface QuestLinks {
	creatures: Set<string>;
	data: ExtractedData;
	gear: Map<string, EntityRef>;
	places: Map<string, QuestPlace>;
	quests: Set<string>;
}

function questLinks(data: ExtractedData, built: DraftEntity[]): QuestLinks {
	const links: QuestLinks = {
		creatures: new Set(),
		data,
		gear: new Map(),
		places: new Map(),
		quests: new Set(data.optionalTable(MAIN_QUESTS).entries.map((e) => e.name)),
	};
	for (const entity of built) {
		const ref: EntityRef = { key: entity.key, kind: entity.kind };
		if (CREATURE_KINDS.has(entity.kind)) {
			links.creatures.add(refKey(ref));
		} else if (GEAR_RECORD_KINDS.has(entity.kind)) {
			links.gear.set(entity.key, ref);
		} else if (isSceneKind(entity.kind)) {
			const { campaign, scene } = entity.data as AreaData;
			links.places.set(entity.key, defined({ area: ref, campaign, scene }));
		}
	}
	return links;
}

const placeOf = (
	links: QuestLinks,
	scene: string | undefined
): QuestPlace | undefined => (scene ? links.places.get(scene) : undefined);

const englishText = (
	data: ExtractedData,
	tid: string | undefined
): string | undefined => {
	const text = data.text(tid);
	return text ? plainGameText(text) : undefined;
};

function objective(
	links: QuestLinks,
	entry: string,
	row: CsvRow
): StoryQuestObjective {
	const monster = str(row.QuestMonsterCond);
	const gear = str(row.QuestGearCond);
	const questType = num(row.QuestType);
	const built: StoryQuestObjective = {
		key: entry,
		questBossRequired: row.QuestBossRequired === true ? true : undefined,
		questEventTypeCond: str(row.QuestEventTypeCond),
		questGearCond: gear ? links.gear.get(gear) : undefined,
		questGearLevelReq: num(row.QuestGearLevelReq),
		questGearTypeCond: str(row.QuestGearTypeCond),
		questLocCond: placeOf(links, str(row.QuestLocCond)),
		questMapReward: placeOf(links, str(row.QuestMapReward)),
		questMonsterCond: monster
			? characterLink(links.data, monster, links.creatures)
			: undefined,
		questSkinTokenReward: num(row.QuestSkinTokenReward),
		questTargetProgress: num(row.QuestTargetProgress),
		questType,
		questVanityItemReward: str(row.QuestVanityItemReward),
		questXpReward: num(row.QuestXpReward),
		questXpTopUpToPassReward: num(row.QuestXpTopUpToPassReward),
		text:
			englishText(links.data, str(row.TID)) ??
			questDescText(links.data, {
				gearLevel: num(row.QuestGearLevelReq),
				progress: num(row.QuestTargetProgress),
				questType,
			}),
	};
	return defined(built);
}

/** Rows of a table grouped by the value of one column, in table order. */
function rowsBy(
	data: ExtractedData,
	table: string,
	column: string
): Map<string, { name: string; row: CsvRow }[]> {
	const groups = new Map<string, { name: string; row: CsvRow }[]>();
	for (const entry of data.optionalTable(table).entries) {
		const row = entry.rows[0] ?? {};
		const owner = str(row[column]);
		if (owner) {
			groups.set(owner, [
				...(groups.get(owner) ?? []),
				{ name: entry.name, row },
			]);
		}
	}
	return groups;
}

/** The enabled steps of every quest, ordered by StepNumber. */
function stepsByQuest(links: QuestLinks): Map<string, StoryQuestStep[]> {
	const { data } = links;
	const objectives = rowsBy(data, MAIN_QUEST_STEP_QUESTS, "MainQuestStep");
	const steps = new Map<string, StoryQuestStep[]>();
	for (const [quest, rows] of rowsBy(data, MAIN_QUEST_STEPS, "MainQuest")) {
		const enabled = rows.filter(({ row }) => row.Disabled !== true);
		const built = enabled.map(({ name, row }): StoryQuestStep => {
			const chat = str(row.ChatCharacter);
			return defined({
				chatCharacter: chat
					? characterLink(data, chat, links.creatures)
					: undefined,
				key: name,
				quests: (objectives.get(name) ?? []).map((item) =>
					objective(links, item.name, item.row)
				),
				stepNumber: num(row.StepNumber),
				text: englishText(data, `TID_${name.toUpperCase()}`),
				unlockDailyMissionsFor: placeOf(links, str(row.UnlockDailyMissionsFor)),
			});
		});
		const order = (step: StoryQuestStep): number =>
			step.stepNumber ?? Number.POSITIVE_INFINITY;
		steps.set(
			quest,
			built.sort((a, b) => order(a) - order(b))
		);
	}
	return steps;
}

const distinct = (refs: EntityRef[]): EntityRef[] => [
	...new Map(refs.map((ref) => [refKey(ref), ref])).values(),
];

/** Release rule of story quests: the quest's own Disabled flag, a name and enabled steps. */
function questRelease(
	key: string,
	row: CsvRow,
	name: string | undefined,
	steps: StoryQuestStep[]
): Release {
	const blockers: string[] = [];
	if (row.Disabled === true) {
		blockers.push("Disabled");
	}
	if (!name) {
		blockers.push("no English name");
	}
	if (steps.length === 0) {
		blockers.push("no enabled steps");
	}
	if (blockers.length === 0) {
		return {
			released: true,
			rule: "main_quests flags: not Disabled, has an English name and enabled steps",
		};
	}
	if (isAllowlisted("storyQuest", key)) {
		return { released: true, rule: "release allowlist" };
	}
	return { released: false, rule: `hidden: ${blockers.join(", ")}` };
}

interface QuestItem extends NamedItem {
	row: CsvRow;
	steps: StoryQuestStep[];
}

/**
 * Story quests from main_quests.csv with their enabled steps and objectives.
 * `built` are the records built before them (scenes, creatures, gear), which
 * the quest rows link to.
 */
export function buildStoryQuests(
	data: ExtractedData,
	built: DraftEntity[]
): DraftEntity[] {
	const links = questLinks(data, built);
	const steps = stepsByQuest(links);
	const items: QuestItem[] = data
		.optionalTable(MAIN_QUESTS)
		.entries.map((entry) => {
			const row = entry.rows[0] ?? {};
			const name = data.text(row.TID);
			const questSteps = steps.get(entry.name) ?? [];
			return {
				key: entry.name,
				name: displayName(name ?? entry.name),
				release: questRelease(entry.name, row, name, questSteps),
				row,
				steps: questSteps,
			};
		});
	// The game's Variation column tells apart quests with the same name.
	resolveSameNames(items, (group) =>
		group.map((item) => {
			const variation = num(item.row.Variation);
			return variation === undefined ? "" : `Variation ${variation}`;
		})
	);
	return items.map((item) => {
		const { row } = item;
		const places = questPlaces(item.steps);
		const campaigns = distinct(
			places.flatMap((place) => (place.campaign ? [place.campaign] : []))
		);
		const required = str(row.MainQuestReq);
		const questData: StoryQuestData = defined({
			appearOrder: num(row.AppearOrder),
			campaigns,
			mainQuestLine: row.MainQuestLine === true ? true : undefined,
			mainQuestReq:
				required && links.quests.has(required)
					? { key: required, kind: "storyQuest" as const }
					: undefined,
			orderNumber: num(row.OrderNumber),
			season: num(row.Season),
			steps: item.steps,
			variation: num(row.Variation),
			xpLevelReq: num(row.XpLevelReq),
		});
		return draftEntity({
			data: questData,
			gameVersion: data.manifest.gameVersion,
			key: item.key,
			keywords: item.steps.flatMap((step) => [
				step.text ?? "",
				step.chatCharacter?.name ?? "",
			]),
			kind: "storyQuest",
			name: item.name,
			nameKey: str(row.TID),
			refs: distinct([...places.map((place) => place.area), ...campaigns]),
			release: item.release,
			stats: [
				...statsFrom(row, "main_quests", QUEST_STAT_COLUMNS, QUEST_STAT_LABELS),
				{
					label: "Steps",
					source: "main_quest_steps",
					value: item.steps.length,
				},
			],
			variant: item.variant,
		});
	});
}

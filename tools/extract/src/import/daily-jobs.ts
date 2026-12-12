import type {
	DailyJob,
	DailyJobBag,
	DailyJobTarget,
} from "@mocodb/game-data/daily-jobs";
import type { AreaData, CharacterLink } from "@mocodb/game-data/entity";
import { plainGameText } from "@mocodb/game-data/text";

import { LOOT_PROFILES } from "../art/wanted";
import type { CsvRow } from "../csv";
import {
	CHARACTERS,
	characterGroup,
	characterLink,
	JOB_NAMED_RULE,
	jobNamedFriendly,
} from "./characters";
import { type DraftEntity, refKey, rehash } from "./entity-factory";
import { type ExtractedData, num, str } from "./load";
import type { ScriptObjective, ScriptReward } from "./quest-script";
import { QuestText } from "./quest-text";
import { areasByMap } from "./quests";

/*
 * The daily jobs of the campaign areas, from the "questBag" steps of the
 * area maps' scripts. Read after the creatures are built, so a job's
 * monsters link to their records. Values and sources: API.md, "Daily jobs".
 */

const QUEST_BAG = "questBag";

interface ScriptJob {
	journalMsg?: string;
	msg?: string;
	objectives?: ScriptObjective[];
}

interface ScriptBag {
	dailyJobCount?: number;
	jobs?: ScriptJob[];
	rewards?: ScriptReward[];
	type?: string;
}

interface JobContext {
	/** "kind:key" of the released records, for the drops' links. */
	creatures: Set<string>;
	data: ExtractedData;
	/** Characters that drop each resource, in characters.csv order. */
	droppers: Map<string, string[]>;
	/** Friendly records by "kind:key", for the job-named ones (the Geckorin). */
	friendlies: Map<string, DraftEntity>;
	text: QuestText;
}

/**
 * The friendly a daily job names (the Geckorin of "Feed the Geckorin 5
 * Berry"), as the link of its targets. Its record is released here, as the
 * job is a daily job of a released area: the game names it nowhere else.
 */
function jobRecipient(
	ctx: JobContext,
	textKey: string
): CharacterLink | undefined {
	const named = jobNamedFriendly(ctx.data, textKey);
	const ref = named ? characterGroup(ctx.data, named.character) : undefined;
	const entity = ref ? ctx.friendlies.get(refKey(ref)) : undefined;
	if (!(named && ref && entity)) {
		return;
	}
	if (!entity.released) {
		entity.released = true;
		entity.releaseRule = JOB_NAMED_RULE;
	}
	ctx.creatures.add(refKey(ref));
	return { character: named.character, name: named.name, ref };
}

/**
 * Whether a loot_profiles.csv row drops its resource: a guaranteed row or a
 * weighted pull. The game's "NoDrop" profiles (such as
 * DragonlingFriendlySoldierNoDrop_NPCBF) name a resource with neither, so
 * nothing drops.
 */
export const lootRowDrops = (row: CsvRow): boolean =>
	row.Guaranteed === true || (num(row.Weight) ?? 0) > 0;

/** For every resource, the characters whose loot profile drops it. */
function droppersByResource(data: ExtractedData): Map<string, string[]> {
	const droppers = new Map<string, string[]>();
	const profiles = data.optionalTable(LOOT_PROFILES);
	for (const entry of data.table(CHARACTERS).entries) {
		const profile = str(entry.rows[0]?.LootProfile);
		for (const row of profiles.get(profile)?.rows ?? []) {
			const resource = str(row.Resources);
			if (!(resource && lootRowDrops(row))) {
				continue;
			}
			const list = droppers.get(resource) ?? [];
			if (!list.includes(entry.name)) {
				list.push(entry.name);
			}
			droppers.set(resource, list);
		}
	}
	return droppers;
}

/**
 * The characters that drop `resource`, once per record: a link per released
 * monster, boss or event record, and by English name alone the ones of a
 * kind the site keeps no records of (the friendly Plump Spirits that drop
 * the Soldier Mask). A monster, boss or event without a released record
 * (test and unused rows, such as a plain "Monster") is left out: nobody
 * meets it in the game.
 */
function sources(ctx: JobContext, resource: string): CharacterLink[] {
	const seen = new Set<string>();
	const links: CharacterLink[] = [];
	for (const character of ctx.droppers.get(resource) ?? []) {
		const group = characterGroup(ctx.data, character);
		const link = characterLink(ctx.data, character, ctx.creatures);
		const id = group ? refKey(group) : link.name && `name:${link.name}`;
		if (!id || seen.has(id)) {
			continue;
		}
		seen.add(id);
		if (link.ref || !group) {
			links.push(link);
		}
	}
	return links;
}

function target(
	ctx: JobContext,
	objective: ScriptObjective
): DailyJobTarget | undefined {
	const key = objective.resource;
	if (objective.type !== "resource" || !key) {
		return;
	}
	return {
		amount: objective.amount ?? 1,
		key,
		name: ctx.text.resourceEnglish(key) ?? key,
		sources: sources(ctx, key),
	};
}

/** `key`, made unique among `used` by a -2, -3 suffix. */
function uniqueKey(used: Set<string>, key: string): string {
	let unique = key;
	for (let n = 2; used.has(unique); n += 1) {
		unique = `${key}-${n}`;
	}
	used.add(unique);
	return unique;
}

function job(
	ctx: JobContext,
	scriptJob: ScriptJob,
	used: Set<string>
): DailyJob | undefined {
	const objectives = scriptJob.objectives ?? [];
	const targets = objectives.flatMap((objective) => {
		const found = target(ctx, objective);
		return found ? [found] : [];
	});
	const textKey = scriptJob.journalMsg ?? scriptJob.msg;
	const english = ctx.data.text(textKey);
	if (!(textKey && english) || targets.length === 0) {
		return;
	}
	const recipient = jobRecipient(ctx, textKey);
	return {
		key: uniqueKey(used, textKey),
		targets: recipient
			? targets.map((found) => ({ ...found, recipient }))
			: targets,
		text: plainGameText(ctx.text.fill(english, objectives)),
	};
}

/** The questBag pools of one map, by "script/step". */
function mapBags(ctx: JobContext, scripts: unknown[]): DailyJobBag[] {
	const bags: DailyJobBag[] = [];
	scripts.forEach((script, scriptIndex) => {
		if (!Array.isArray(script)) {
			return;
		}
		(script as ScriptBag[]).forEach((step, stepIndex) => {
			if (step?.type !== QUEST_BAG) {
				return;
			}
			const used = new Set<string>();
			const jobs = (step.jobs ?? []).flatMap((scriptJob) => {
				const found = job(ctx, scriptJob, used);
				return found ? [found] : [];
			});
			if (jobs.length === 0) {
				return;
			}
			bags.push({
				id: `${scriptIndex}/${stepIndex}`,
				jobs,
				pick: Math.min(step.dailyJobCount ?? 1, jobs.length),
				rewards: (step.rewards ?? []).flatMap((reward) => {
					const line = ctx.text.reward(reward);
					return line ? [line] : [];
				}),
			});
		});
	});
	return bags;
}

/**
 * Sets `data.dailyJobs` on the area records whose map holds daily job pools:
 * the map's first released area record, as the questlines place their steps.
 * A map without a released area (test maps) gives no record pools.
 */
export function addDailyJobs(
	data: ExtractedData,
	entities: DraftEntity[]
): void {
	const areas = new Map(
		entities
			.filter((entity) => entity.kind === "area" && entity.released)
			.map((entity) => [entity.key, entity])
	);
	const ctx: JobContext = {
		creatures: new Set(
			entities.filter((entity) => entity.released).map(refKey)
		),
		data,
		droppers: droppersByResource(data),
		friendlies: new Map(
			entities
				.filter((entity) => entity.kind === "friendly")
				.map((entity) => [refKey(entity), entity])
		),
		text: new QuestText(data),
	};
	const mapAreas = areasByMap(data);
	for (const mapName of data.manifest.maps) {
		const record = (mapAreas.get(mapName) ?? [])
			.filter((ref) => ref.kind === "area")
			.map((ref) => areas.get(ref.key))
			.find(Boolean);
		const map = record ? data.map(mapName) : undefined;
		const bags = map ? mapBags(ctx, map.scripts) : [];
		if (!record || bags.length === 0) {
			continue;
		}
		const areaData = record.data as AreaData;
		areaData.dailyJobs = [...(areaData.dailyJobs ?? []), ...bags];
		rehash(record);
	}
}

/** resources.csv keys of the items that the released areas' daily jobs ask for. */
export function jobItemKeys(entities: DraftEntity[]): Set<string> {
	const keys = new Set<string>();
	for (const entity of entities) {
		if (entity.kind !== "area" || !entity.released) {
			continue;
		}
		for (const bag of (entity.data as AreaData).dailyJobs ?? []) {
			for (const daily of bag.jobs) {
				for (const want of daily.targets) {
					keys.add(want.key);
				}
			}
		}
	}
	return keys;
}

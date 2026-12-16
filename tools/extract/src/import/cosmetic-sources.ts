import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { CosmeticSource } from "@mocodb/game-data/entity";
import { displayName } from "@mocodb/game-data/text";

import { COSMETICS_TABLE } from "../cosmetics";
import type { TableEntry } from "../csv";
import { type ExtractedData, num, str } from "./load";
import { MAIN_QUEST_STEP_QUESTS, MAIN_QUEST_STEPS } from "./story-quests";

/**
 * Where the game gives out a cosmetic, read from its own files only:
 *
 * - Weapon Sprints: the point collecting events (events/<file>.json, type
 *   POINT_COLLECTING_EVENT) list their rewards, a free and a premium one per
 *   step (`parameters.rewards[]`, `freeReward` and `premiumReward`). A
 *   cosmetic reward names the item by its global id (`Skin.skin`, the
 *   `GlobalId` of tables/cosmetics.json). The sprint's name is the game's
 *   "<WEAPON> SPRINT" with the set name of `nameTid`, or the event's own
 *   English name (`nameTxt`); its dates are the event's start and end. An
 *   end many years after the start (the rookie sprint of new players) only
 *   means "always on", so it is left out.
 * - The Premium Style Pass of a sprint: the shop offer event (SHOP_OFFER)
 *   whose `PcePremium.pceCode` is the sprint's `code`. Its price is the US
 *   price of its price point (`PricePoint.pricePoint`, a game id into
 *   pricepoints.csv, whose base tier names a billing package; billing
 *   packages give the price in US cents).
 * - Story quests: an objective of main_quest_step_quests.csv with a
 *   `QuestVanityItemReward` gives that cosmetic; its step names the quest.
 * - Starter outfits: cosmetics with a `starterOutfitCode`.
 *
 * Cosmetics sold in the shop have no source: the shop's stock and prices
 * come from the game's server, not its files, so none is guessed.
 */

export const PRICEPOINTS = "csv_logic/pricepoints";
export const BILLING_PACKAGES = "csv_client/billing_packages";

const SPRINT_EVENT = "POINT_COLLECTING_EVENT";
/** The game's title of a sprint: "<WEAPON> SPRINT". */
const SPRINT_TITLE = "TID_WEAPON_PASS_TITLE_FULL";
const SPRINT_TITLE_SLOT = "<WEAPON>";
const ENGLISH = "EN";
/** Events the game team keeps for tests ("TEST - ...", "TEST_TROFEUM ..."). */
const TEST_EVENT = /^test(?![a-z])/i;
/** "20261101T000000.000Z" */
const GAME_DATE = /^(\d{4})(\d{2})(\d{2})T/;

/** An event that runs longer than this has no real end. */
const MAX_EVENT_YEARS = 5;

/** A game id is the table's number times 100000 plus the row's index. */
const GAME_ID_ROWS = 100_000;
const PRICEPOINT_TABLE_ID = 4002;
/** The price tier the game names a price point by ("mo.co Pass $8.99"). */
const BASE_TIER = 100;

type Json = Record<string, unknown>;

const isRecord = (value: unknown): value is Json =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const records = (value: unknown): Json[] =>
	Array.isArray(value) ? value.filter(isRecord) : [];

/** Every event file the extract copied (manifest `events`). */
function readEvents(data: ExtractedData): Json[] {
	const names: unknown = data.manifest.events;
	return (Array.isArray(names) ? names : []).flatMap((name) => {
		if (typeof name !== "string") {
			return [];
		}
		const path = join(data.dir, "events", `${name}.json`);
		if (!existsSync(path)) {
			return [];
		}
		const event: unknown = JSON.parse(readFileSync(path, "utf8"));
		return isRecord(event) ? [event] : [];
	});
}

/** "20261101T000000.000Z" to "2026-11-01". */
export const gameDate = (value: unknown): string | undefined => {
	const match = typeof value === "string" ? GAME_DATE.exec(value) : null;
	return match ? `${match[1]}-${match[2]}-${match[3]}` : undefined;
};

/** An event's last day, unless it is so far off that the event has no end. */
export function eventEnd(starts?: string, ends?: string): string | undefined {
	const years = Number(ends?.slice(0, 4)) - Number(starts?.slice(0, 4));
	return years > MAX_EVENT_YEARS ? undefined : ends;
}

/** The English text of an event's own text list (`nameTxt`). */
const englishOf = (texts: unknown): string | undefined => {
	const text = records(texts).find(
		(item) => item.LanguageCode === ENGLISH
	)?.Text;
	return typeof text === "string" && text.trim() !== "" ? text : undefined;
};

/** "Medicine Ball Sprint", "Rookie Weapon Sprint". */
function sprintName(data: ExtractedData, parameters: Json): string | undefined {
	const set = data.text(str(parameters.nameTid as string));
	if (set) {
		const title = data.text(SPRINT_TITLE);
		return displayName(
			title?.includes(SPRINT_TITLE_SLOT)
				? title.replace(SPRINT_TITLE_SLOT, set)
				: `${set} SPRINT`
		);
	}
	const own = englishOf(parameters.nameTxt);
	return own ? displayName(own) : undefined;
}

/** The global ids of the cosmetics a reward gives, its bundle's too. */
function rewardSkins(reward: unknown): number[] {
	if (!isRecord(reward)) {
		return [];
	}
	const out: number[] = [];
	const skin = isRecord(reward.Skin) ? Number(reward.Skin.skin) : Number.NaN;
	if (Number.isSafeInteger(skin)) {
		out.push(skin);
	}
	const bundle = isRecord(reward.Bundle) ? reward.Bundle.children : undefined;
	for (const child of records(bundle)) {
		out.push(...rewardSkins(child.reward));
	}
	return out;
}

/** The row a game id points at in pricepoints.csv. */
function pricePointRow(entries: TableEntry[], id: number) {
	if (Math.floor(id / GAME_ID_ROWS) !== PRICEPOINT_TABLE_ID) {
		return;
	}
	const index = id % GAME_ID_ROWS;
	const entry = entries[index];
	/* The first row has no _instanceId in the extracted tables; every other row has its index. */
	const instance = num(entry?.rows[0]?._instanceId) ?? 0;
	return instance === index ? entry : undefined;
}

/** The US price in cents of a price point's base tier. */
function priceUsCents(data: ExtractedData, pricePoint: unknown) {
	const id = Number(pricePoint);
	if (!Number.isSafeInteger(id)) {
		return;
	}
	const entry = pricePointRow(data.optionalTable(PRICEPOINTS).entries, id);
	const tier =
		entry?.rows.find((row) => num(row.Tiers) === BASE_TIER) ?? entry?.rows[0];
	const billing = data
		.optionalTable(BILLING_PACKAGES)
		.row(str(tier?.BillingPackages));
	const cents = num(billing?.USD);
	return cents !== undefined && cents > 0 ? cents : undefined;
}

/** The US price of a shop offer, when it is an enabled offer with a price point. */
function offerPrice(data: ExtractedData, event: Json): number | undefined {
	if (event.type !== "SHOP_OFFER" || event.isEnabled === false) {
		return;
	}
	const parameters = isRecord(event.parameters) ? event.parameters : {};
	const cost = isRecord(parameters.costTypeSelectorObject)
		? parameters.costTypeSelectorObject
		: {};
	return isRecord(cost.PricePoint)
		? priceUsCents(data, cost.PricePoint.pricePoint)
		: undefined;
}

/** The sprint codes whose premium track a shop offer sells. */
function offerPassCodes(event: Json): number[] {
	const parameters = isRecord(event.parameters) ? event.parameters : {};
	const codes: number[] = [];
	for (const item of records(parameters.offerItems)) {
		const code = isRecord(item.PcePremium)
			? num(item.PcePremium.pceCode as number)
			: undefined;
		if (code !== undefined) {
			codes.push(code);
		}
	}
	return codes;
}

/** The Premium Style Pass price of each sprint, by the sprint's code. */
function passPrices(data: ExtractedData, events: Json[]): Map<number, number> {
	const out = new Map<number, number>();
	for (const event of events) {
		const price = offerPrice(data, event);
		if (price === undefined) {
			continue;
		}
		for (const code of offerPassCodes(event)) {
			if (!out.has(code)) {
				out.set(code, price);
			}
		}
	}
	return out;
}

/** Cosmetic entry names by global id. */
function cosmeticsById(data: ExtractedData): Map<number, string> {
	const out = new Map<number, string>();
	for (const entry of data.optionalTable(COSMETICS_TABLE).entries) {
		const id = num(entry.rows[0]?.GlobalId);
		if (id !== undefined) {
			out.set(id, entry.name);
		}
	}
	return out;
}

const add = (
	out: Map<string, CosmeticSource[]>,
	key: string,
	source: CosmeticSource
) => {
	const list = out.get(key) ?? [];
	const same = JSON.stringify(source);
	if (!list.some((known) => JSON.stringify(known) === same)) {
		list.push(source);
	}
	out.set(key, list);
};

/** What every reward of one sprint shares: its name, dates and pass price. */
interface SprintInfo {
	ends?: string;
	name: string;
	pass?: number;
	starts?: string;
}

/** A live sprint's shared facts and rewards; undefined for other events and tests. */
function sprintOf(
	data: ExtractedData,
	event: Json,
	prices: Map<number, number>
): { info: SprintInfo; rewards: Json[] } | undefined {
	const parameters = isRecord(event.parameters) ? event.parameters : {};
	const name = sprintName(data, parameters);
	if (
		event.type !== SPRINT_EVENT ||
		event.isEnabled === false ||
		!name ||
		TEST_EVENT.test(String(event.name ?? ""))
	) {
		return;
	}
	const code = num(parameters.code as number);
	const starts = gameDate(event.startDateTime);
	return {
		info: {
			ends: eventEnd(starts, gameDate(event.endDateTime)),
			name,
			pass: code === undefined ? undefined : prices.get(code),
			starts,
		},
		rewards: records(parameters.rewards),
	};
}

/** The source of one sprint reward on one track. */
const sprintSource = (
	{ ends, name, pass, starts }: SprintInfo,
	track: "free" | "premium",
	reward: number
): CosmeticSource => ({
	...(ends ? { ends } : {}),
	name,
	...(track === "premium" && pass !== undefined ? { passUsCents: pass } : {}),
	reward,
	...(starts ? { starts } : {}),
	track,
	type: "sprint",
});

function addSprints(
	data: ExtractedData,
	out: Map<string, CosmeticSource[]>
): void {
	const byId = cosmeticsById(data);
	if (byId.size === 0) {
		return;
	}
	const events = readEvents(data);
	const prices = passPrices(data, events);
	for (const event of events) {
		const sprint = sprintOf(data, event, prices);
		for (const [index, step] of (sprint?.rewards ?? []).entries()) {
			const reward = (num(step.__id as number) ?? index) + 1;
			for (const track of ["free", "premium"] as const) {
				for (const id of rewardSkins(step[`${track}Reward`])) {
					const key = byId.get(id);
					if (key && sprint) {
						add(out, key, sprintSource(sprint.info, track, reward));
					}
				}
			}
		}
	}
}

function addStoryQuests(
	data: ExtractedData,
	out: Map<string, CosmeticSource[]>
): void {
	const steps = data.optionalTable(MAIN_QUEST_STEPS);
	for (const entry of data.optionalTable(MAIN_QUEST_STEP_QUESTS).entries) {
		for (const row of entry.rows) {
			const item = str(row.QuestVanityItemReward);
			if (!item) {
				continue;
			}
			const quest = str(steps.row(str(row.MainQuestStep))?.MainQuest);
			add(out, item, {
				...(quest ? { quest: { key: quest, kind: "storyQuest" } } : {}),
				type: "storyQuest",
			});
		}
	}
}

function addStarters(
	data: ExtractedData,
	out: Map<string, CosmeticSource[]>
): void {
	for (const entry of data.optionalTable(COSMETICS_TABLE).entries) {
		if (num(entry.rows[0]?.starterOutfitCode) !== undefined) {
			add(out, entry.name, { type: "starter" });
		}
	}
}

/** Every source the game files give, by cosmetic entry name, sprints first. */
export function cosmeticSources(
	data: ExtractedData
): Map<string, CosmeticSource[]> {
	const out = new Map<string, CosmeticSource[]>();
	addSprints(data, out);
	addStoryQuests(data, out);
	addStarters(data, out);
	return out;
}

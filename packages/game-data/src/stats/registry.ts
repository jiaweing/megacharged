import type { Stat } from "../entity";
import type { EntityKind } from "../kinds";
import { CAMPAIGN_RULES, QUEST_RULES } from "./count-rules";
import { CREATURE_RULES, MATERIAL_RULES } from "./creature-rules";
import { GEAR_RULES } from "./gear-rules";
import { SCENE_RULES, ZONE_RULES } from "./place-rules";
import type { KeptRule, StatPlace, StatRule, StatValue } from "./rule";

/**
 * Every stat column any record type has, kept or dropped, in the order kept
 * stats are shown. The importer stores only kept columns and every page shows
 * stats through `showStats`, so a column reaches a page only from here.
 */
export const STAT_RULES: readonly StatRule[] = [
	...CREATURE_RULES,
	...MATERIAL_RULES,
	...GEAR_RULES,
	...SCENE_RULES,
	...ZONE_RULES,
	...CAMPAIGN_RULES,
	...QUEST_RULES,
];

const ruleKey = (kind: EntityKind, source: string): string =>
	`${kind}|${source}`;

interface Placed {
	order: number;
	rule: StatRule;
}

const BY_KIND_AND_SOURCE = new Map<string, Placed>();
for (const [order, rule] of STAT_RULES.entries()) {
	for (const kind of rule.kinds) {
		const key = ruleKey(kind, rule.source);
		if (BY_KIND_AND_SOURCE.has(key)) {
			throw new Error(
				`stat registry: ${rule.source} is listed twice for ${kind}`
			);
		}
		BY_KIND_AND_SOURCE.set(key, { order, rule });
	}
}

/** The rule of one column for one record type, kept or dropped. */
export const statRule = (
	kind: EntityKind,
	source: string
): StatRule | undefined => BY_KIND_AND_SOURCE.get(ruleKey(kind, source))?.rule;

/** True when a kept rule has a stat at that place: a whole-item fact is never a level's. */
const keptAt = (rule: KeptRule, place: StatPlace): boolean =>
	!(rule.wholeItem && place === "level");

/** The rule of a column when it is kept for the record type at that place of a record. */
export function keptRule(
	kind: EntityKind,
	source: string,
	place: StatPlace = "record"
): KeptRule | undefined {
	const rule = statRule(kind, source);
	return rule?.keep && keptAt(rule, place) ? rule : undefined;
}

/** True when a value of a kept column says something to a player. */
export const showsValue = (rule: KeptRule, value: StatValue): boolean =>
	rule.shows ? rule.shows(value) : true;

/**
 * The kept columns of one game table the importer stores as stats for a
 * record type at that place of a record, in display order.
 */
export const keptColumns = (
	kind: EntityKind,
	table: string,
	place: StatPlace = "record"
): KeptRule[] =>
	STAT_RULES.filter(
		(rule): rule is KeptRule =>
			rule.keep &&
			!rule.fromData &&
			keptAt(rule, place) &&
			rule.kinds.includes(kind) &&
			rule.source.startsWith(`${table}.`)
	);

/** A stat in the words of the page. */
export interface ShownStat {
	hint?: string;
	label: string;
	source: string;
	value: string;
}

const orderOf = (kind: EntityKind, source: string): number =>
	BY_KIND_AND_SOURCE.get(ruleKey(kind, source))?.order ??
	Number.POSITIVE_INFINITY;

/** One value of a column as the page shows it, or undefined when it is not shown. */
export function showValue(
	kind: EntityKind,
	source: string,
	value: StatValue | undefined,
	place: StatPlace = "record"
): ShownStat | undefined {
	const rule = keptRule(kind, source, place);
	if (
		!rule ||
		value === undefined ||
		value === "" ||
		!showsValue(rule, value)
	) {
		return;
	}
	return {
		hint: rule.hint,
		label: rule.label,
		source,
		value: rule.format(value),
	};
}

/**
 * The kept stats at one place of a record (its own, or one level's) in
 * display order, dropped and silent ones left out.
 */
export function showStats(
	kind: EntityKind,
	stats: readonly Stat[],
	place: StatPlace = "record"
): ShownStat[] {
	return stats
		.filter((stat) => !keptRule(kind, stat.source)?.fromData)
		.sort((a, b) => orderOf(kind, a.source) - orderOf(kind, b.source))
		.map((stat) => showValue(kind, stat.source, stat.value, place))
		.filter((shown): shown is ShownStat => shown !== undefined);
}

export interface LeadStat {
	rule: KeptRule;
	shown: ShownStat;
}

/** The stat a card leads with: the first shown stat of the record. */
export function leadStat(
	kind: EntityKind,
	stats: readonly Stat[] | undefined
): LeadStat | undefined {
	const [shown] = showStats(kind, stats ?? []);
	if (!shown) {
		return;
	}
	const rule = keptRule(kind, shown.source);
	return rule ? { rule, shown } : undefined;
}

/** The stat sort of a shelf: the button label and the column it sorts by. */
export interface ShelfSort {
	label: string;
	source: string;
}

/** One column of a record as its card shows it, or undefined when it has none. */
export function cardStat(
	kind: EntityKind,
	stats: readonly Stat[] | undefined,
	source: string
): LeadStat | undefined {
	const stat = stats?.find((item) => item.source === source);
	const shown = stat && showValue(kind, source, stat.value);
	const rule = keptRule(kind, source);
	return shown && rule ? { rule, shown } : undefined;
}

/** Share of a list that must have a column for every card to lead with it. */
const LIST_LEAD_SHARE = 0.8;

/**
 * The column every card of a list leads with, so the cards read alike (all
 * gadgets by cooldown, not some by damage and some by cooldown): the shown
 * column most records have, earliest in display order on a tie, when nearly
 * all have it. Undefined when the records have too little in common (each
 * passive does its own thing): each card then leads with its own first stat.
 * Whole-item facts (the level an item unlocks around) never lead a list.
 */
export function listLead(
	kind: EntityKind,
	records: readonly { stats?: readonly Stat[] }[]
): string | undefined {
	const counts = new Map<string, number>();
	for (const record of records) {
		for (const shown of showStats(kind, record.stats ?? [])) {
			if (!keptRule(kind, shown.source)?.wholeItem) {
				counts.set(shown.source, (counts.get(shown.source) ?? 0) + 1);
			}
		}
	}
	let best: { count: number; source: string } | undefined;
	for (const [source, count] of counts) {
		if (
			!best ||
			count > best.count ||
			(count === best.count &&
				orderOf(kind, source) < orderOf(kind, best.source))
		) {
			best = { count, source };
		}
	}
	return best && best.count >= records.length * LIST_LEAD_SHARE
		? best.source
		: undefined;
}

/** The shelf sort of a record type: the lead stat that sorts, its label and column. */
export function shelfSort(
	kind: EntityKind,
	records: readonly { stats?: readonly Stat[] }[]
): ShelfSort | undefined {
	for (const record of records) {
		const lead = leadStat(kind, record.stats);
		if (lead?.rule.sortLabel) {
			return { label: lead.rule.sortLabel, source: lead.rule.source };
		}
	}
}

/** The number a record has in one column, for sorting; minus infinity when it has none. */
export function statNumber(
	stats: readonly Stat[] | undefined,
	source: string
): number {
	const value = stats?.find((stat) => stat.source === source)?.value;
	return typeof value === "number" ? value : Number.NEGATIVE_INFINITY;
}

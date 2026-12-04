import type { GearData, Stat } from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { isAllowlisted, NOT_LIVE_NAME } from "@mocodb/game-data/release";

import type { CsvRow } from "../csv";
import { GEAR, SKILLS } from "./creatures";
import {
	type DraftEntity,
	draftEntity,
	type Release,
	statsFrom,
} from "./entity-factory";
import { type ExtractedData, num, str } from "./load";

/** gear.csv Type values and the entity kind each becomes. */
const GEAR_KINDS: Record<string, EntityKind> = {
	Passive: "passive",
	PowerGem: "upgradeCore",
	Skill: "gadget",
	Weapon: "weapon",
};

/** Kinds that must carry EstimatedXpLevel, the data's mark of the normal player progression. */
const NEEDS_PROGRESSION_LEVEL = new Set<EntityKind>([
	"weapon",
	"gadget",
	"passive",
]);
/** UnlockXpLevel and BlueprintWeight values the data uses for "never". */
const NEVER_UNLOCK_LEVEL = 9999;
const NEVER_BLUEPRINT_WEIGHT = 999;
const EVENT_PREFIX = "Event_";

/** gear.csv bookkeeping columns that are not stats. */
const NOT_STATS = new Set([
	"OrderNumber",
	"BlueprintWeight",
	"UnlockXpLevel",
	"RandomDropUnlockLevel",
	"LevelOffset",
	"StartLevelOffset",
	"_instanceId",
]);

const SKILL_STAT_COLUMNS = [
	"Damage",
	"Healing",
	"CooldownMs",
	"StartCooldownMs",
	"ChargeCount",
	"MaxCharges",
	"AttackRange",
	"AttackAngle",
	"ProjectileCount",
	"ChanneledAttackCount",
	"SummonedCount",
	"PushbackDistance",
] as const;

const numericColumns = (row: CsvRow): string[] =>
	Object.keys(row).filter(
		(column) => typeof row[column] === "number" && !NOT_STATS.has(column)
	);

export function gearRelease(
	kind: EntityKind,
	name: string,
	row: CsvRow,
	hasEnglishName: boolean
): Release {
	const blockers: string[] = [];
	if (row.Disabled === true) {
		blockers.push("Disabled");
	}
	if (row.ForPlayer !== true) {
		blockers.push("not ForPlayer");
	}
	if (!hasEnglishName) {
		blockers.push("no English name");
	}
	if (
		num(row.UnlockXpLevel) === NEVER_UNLOCK_LEVEL ||
		num(row.BlueprintWeight) === NEVER_BLUEPRINT_WEIGHT
	) {
		blockers.push("never-unlock marker");
	}
	if (name.startsWith(EVENT_PREFIX)) {
		blockers.push("event-only gear");
	}
	if (NOT_LIVE_NAME.test(name)) {
		blockers.push("test or debug name");
	}
	if (
		NEEDS_PROGRESSION_LEVEL.has(kind) &&
		num(row.EstimatedXpLevel) === undefined
	) {
		blockers.push("no EstimatedXpLevel");
	}
	if (blockers.length === 0) {
		return {
			released: true,
			rule: "gear flags: enabled, for players, in the progression, has an English name",
		};
	}
	if (isAllowlisted(kind, name)) {
		return { released: true, rule: "release allowlist" };
	}
	return { released: false, rule: `hidden: ${blockers.join(", ")}` };
}

export function buildGear(data: ExtractedData): DraftEntity[] {
	const entities: DraftEntity[] = [];
	for (const entry of data.table(GEAR).entries) {
		const row = entry.rows[0] ?? {};
		const gearType = str(row.Type) ?? "";
		const kind = GEAR_KINDS[gearType];
		if (!kind || row.ForPlayer !== true) {
			continue;
		}
		const name = data.text(row.TID);
		const skillName = str(row.Skill);
		const skillStats: Stat[] = statsFrom(
			data.table(SKILLS).row(skillName),
			"skills",
			SKILL_STAT_COLUMNS
		);
		const levels =
			entry.rows.length > 1
				? entry.rows.map((level) =>
						statsFrom(level, "gear", numericColumns(level))
					)
				: [];
		const gearData: GearData = { gearType, levels, skill: skillName };
		entities.push(
			draftEntity({
				data: gearData,
				description: data.text(row.InfoTID),
				descriptionKey: str(row.InfoTID),
				gameVersion: data.manifest.gameVersion,
				key: entry.name,
				keywords: [gearType, str(row.Role) ?? ""],
				kind,
				name: name ?? entry.name,
				nameKey: str(row.TID),
				release: gearRelease(kind, entry.name, row, name !== undefined),
				stats: [...statsFrom(row, "gear", numericColumns(row)), ...skillStats],
			})
		);
	}
	return entities;
}

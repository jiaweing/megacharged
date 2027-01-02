import type { GearData, Stat } from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { isAllowlisted, isNotLiveKey } from "@mocodb/game-data/release";
import { displayName, plainGameText } from "@mocodb/game-data/text";

import type { CsvRow, TableEntry } from "../csv";
import { GEAR, SKILLS } from "./creatures";
import {
	type DraftEntity,
	draftEntity,
	type Release,
	statsFrom,
} from "./entity-factory";
import { type KitWeapon, kitWeapons } from "./kit-weapons";
import { BATTLE_KIT_LEVELS, kitAccess, LOCKED_KIT } from "./kits";
import { type ExtractedData, num, str } from "./load";
import { type NamedItem, resolveSameNames } from "./same-names";

/** gear.csv Type values and the entity kind each becomes. */
const GEAR_KINDS: Record<string, EntityKind> = {
	Passive: "passive",
	PowerGem: "upgradeCore",
	Skill: "gadget",
	Weapon: "weapon",
};

/** The kinds of gear records, for imports that link to gear by key. */
export const GEAR_RECORD_KINDS: ReadonlySet<EntityKind> = new Set(
	Object.values(GEAR_KINDS)
);

/**
 * Gear kinds that show their game icon, never a 3D model. Their prefabs are
 * the in-game holders, not the item: every passive is the same yellow gadget
 * cartridge and every upgrade core a dark smart ring, while the game's own
 * icons (and the item screen) show the passive's charm and the core's
 * diamond crystal. The models step makes none for them (wanted.ts) and the
 * import links none (art-links.ts), so an older models.json cannot bring
 * the cartridges and rings back.
 */
export const ICON_ONLY_GEAR_KINDS: ReadonlySet<EntityKind> = new Set([
	"passive",
	"upgradeCore",
]);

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
/** The release blocker of an older weapon row while the game has battle kits. */
export const NOT_KIT_WEAPON =
	"not the weapon of a battle kit players can unlock";
const KIT_WEAPON_RULE =
	"weapon of a battle kit players can unlock (kits.ts, kit-weapons.ts)";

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
	hasEnglishName: boolean,
	/** The row belongs only to battle kits players cannot unlock (kits.ts). */
	kitLocked = false,
	/**
	 * A weapon row that is no kit's weapon, in a game whose weapons are its
	 * battle kits (kit-weapons.ts).
	 */
	notKitWeapon = false
): Release {
	const blockers: string[] = [];
	if (row.Disabled === true) {
		blockers.push("Disabled");
	}
	if (kitLocked) {
		blockers.push(LOCKED_KIT);
	}
	if (notKitWeapon) {
		blockers.push(NOT_KIT_WEAPON);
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
	if (isNotLiveKey(name)) {
		blockers.push("test or prototype name");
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

/** One player gear row with its kind and the release decision of its own flags. */
interface GearItem extends NamedItem {
	entry: TableEntry;
	kind: EntityKind;
	/** Of a weapon of the current game: its battle kit (kit-weapons.ts). */
	kitWeapon?: KitWeapon;
}

/** The record kind of a gear.csv row, or undefined when it is no player gear. */
export const playerGearKind = (row: CsvRow): EntityKind | undefined =>
	row.ForPlayer === true ? GEAR_KINDS[str(row.Type) ?? ""] : undefined;

function readGear(data: ExtractedData): GearItem[] {
	const items: GearItem[] = [];
	const kits = kitAccess(data);
	const weapons = kitWeapons(data);
	for (const entry of data.table(GEAR).entries) {
		const row = entry.rows[0] ?? {};
		const kind = playerGearKind(row);
		if (!kind) {
			continue;
		}
		const kitWeapon = kind === "weapon" ? weapons.get(entry.name) : undefined;
		if (kitWeapon) {
			items.push({
				entry,
				key: entry.name,
				kind,
				kitWeapon,
				name: kitWeapon.name,
				rank: 1,
				release: { released: true, rule: KIT_WEAPON_RULE },
			});
			continue;
		}
		const name = data.text(row.TID);
		items.push({
			entry,
			key: entry.name,
			kind,
			name: displayName(name ?? entry.name),
			release: gearRelease(
				kind,
				entry.name,
				row,
				name !== undefined,
				kits.gearLocked(entry.name),
				kind === "weapon" && weapons.size > 0
			),
		});
	}
	return items;
}

/**
 * The gear.csv entry a record's stats come from: a kit weapon's attack row
 * (an older row the record may be keyed by has outdated numbers), else its own.
 */
const statsEntry = (data: ExtractedData, item: GearItem): TableEntry =>
	(item.kitWeapon && data.table(GEAR).get(item.kitWeapon.attack)) || item.entry;

/**
 * What a kit weapon takes to get: the Weaponsmith level that unlocks it and
 * the Chaos Energy to build it. Only the kit's first level is a price of its
 * own; every later level of every kit has the same doubling numbers in the
 * files, so none of those is shown.
 */
function kitUnlock(
	data: ExtractedData,
	{ kit }: KitWeapon
): Pick<GearData, "buildCost" | "unlockLevel"> {
	const first = data
		.optionalTable(BATTLE_KIT_LEVELS)
		.entries.map(({ rows }) => rows[0])
		.find((row) => str(row?.BattleKit) === kit.name && num(row?.Level) === 1);
	const buildCost = num(first?.ChaosEnergyCost);
	const unlockLevel = num(kit.rows[0]?.WeaponsmithLevel);
	return {
		...(buildCost === undefined ? {} : { buildCost }),
		...(unlockLevel === undefined ? {} : { unlockLevel }),
	};
}

export function buildGear(data: ExtractedData): DraftEntity[] {
	const items = readGear(data);
	for (const kind of new Set(items.map((item) => item.kind))) {
		// Gear has no flag that tells same-named rows apart: the first row is
		// shown, a kit's weapon before any older row of the same name.
		resolveSameNames(items.filter((item) => item.kind === kind));
	}
	return items.map((item) => {
		const { kind, kitWeapon, name, release } = item;
		const entry = statsEntry(data, item);
		const row = entry.rows[0] ?? {};
		const kitRow = kitWeapon?.kit.rows[0];
		const textRow = kitRow ?? row;
		const gearType = str(row.Type) ?? "";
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
		const gearData: GearData = {
			gearType,
			levels,
			skill: skillName,
			...(kitWeapon ? kitUnlock(data, kitWeapon) : {}),
		};
		const description = data.text(textRow.InfoTID);
		return draftEntity({
			data: gearData,
			// A kit's text can carry the game's paragraph tags (Pyro's <P>).
			description:
				kitRow && description ? plainGameText(description) : description,
			descriptionKey: str(textRow.InfoTID),
			gameVersion: data.manifest.gameVersion,
			key: item.key,
			keywords: [
				gearType,
				str(row.Role) ?? "",
				...(kitRow ? [str(kitRow.Category) ?? ""] : []),
			],
			kind,
			name,
			nameKey: str(textRow.TID),
			release,
			stats: [...statsFrom(row, "gear", numericColumns(row)), ...skillStats],
		});
	});
}

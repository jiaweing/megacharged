import type {
	EntityRef,
	GearData,
	MutationData,
} from "@mocodb/game-data/entity";
import { isNotLiveKey } from "@mocodb/game-data/release";
import { displayName, plainGameText } from "@mocodb/game-data/text";

import type { CsvRow } from "../csv";
import { GEAR } from "./creatures";
import {
	type DraftEntity,
	draftEntity,
	type Release,
	rehash,
} from "./entity-factory";
import { type KitWeapon, kitWeapons } from "./kit-weapons";
import { kitAccess, LOCKED_KIT } from "./kits";
import { type ExtractedData, num, str } from "./load";
import { type NamedItem, resolveSameNames } from "./same-names";

/**
 * Weapon mutations, from gear_mutations.csv: each row turns one part of a
 * weapon (its attack or one of its four skills, `SourceGear`) into a stronger
 * one (`TargetGear`), from a weapon level on (`LevelRequirement`), for a core
 * of its own (`UsedResource`) and Chaos Energy (`ChaosEnergyCost`). The name,
 * text and icon are the target's gear.csv row; the text is its TID with
 * "_DESC".
 *
 * The weapon is the battle kit weapon (kit-weapons.ts) whose kit names the
 * source as its attack or a skill.
 *
 * Released: a weapon players can unlock, an enabled target with an English
 * name, and no test name.
 */

export const GEAR_MUTATIONS = "csv_logic/gear_mutations";

/** The battle_kits columns that name the parts of a weapon. */
const KIT_PARTS = ["Weapon", "Gear1", "Gear2", "Gear3", "Gear4"] as const;
const TEXT_SUFFIX = "_DESC";
const RELEASED_RULE =
	"mutation of a weapon players can unlock, enabled, has an English name";

interface MutationItem extends NamedItem {
	description?: string;
	row: CsvRow;
	target?: CsvRow;
	weapon?: KitWeapon;
}

/** The weapon of each gear.csv row that is a part of one; the first kit wins. */
function weaponByPart(data: ExtractedData): Map<string, KitWeapon> {
	const out = new Map<string, KitWeapon>();
	for (const weapon of kitWeapons(data).values()) {
		for (const column of KIT_PARTS) {
			const part = str(weapon.kit.rows[0]?.[column]);
			if (part && !out.has(part)) {
				out.set(part, weapon);
			}
		}
	}
	return out;
}

function mutationRelease(
	key: string,
	item: Pick<MutationItem, "target" | "weapon">,
	english: string | undefined,
	kitLocked: boolean
): Release {
	const blockers: string[] = [];
	if (!item.target || item.target.Disabled === true) {
		blockers.push("Disabled");
	}
	if (kitLocked) {
		blockers.push(LOCKED_KIT);
	} else if (!item.weapon) {
		blockers.push("no weapon players can unlock");
	}
	if (!english) {
		blockers.push("no English name");
	}
	if (isNotLiveKey(key)) {
		blockers.push("test or prototype name");
	}
	return blockers.length === 0
		? { released: true, rule: RELEASED_RULE }
		: { released: false, rule: `hidden: ${blockers.join(", ")}` };
}

function mutationItems(data: ExtractedData): MutationItem[] {
	const gear = data.optionalTable(GEAR);
	const kits = kitAccess(data);
	const weapons = weaponByPart(data);
	const items: MutationItem[] = [];
	for (const entry of data.optionalTable(GEAR_MUTATIONS).entries) {
		const [row] = entry.rows;
		if (!row) {
			continue;
		}
		const source = str(row.SourceGear) ?? "";
		const target = gear.row(str(row.TargetGear));
		const weapon = weapons.get(source);
		const nameKey = str(target?.TID);
		const english = data.text(nameKey);
		const text = nameKey ? data.text(`${nameKey}${TEXT_SUFFIX}`) : undefined;
		items.push({
			...(text ? { description: plainGameText(text) } : {}),
			key: entry.name,
			name: displayName(english ?? entry.name),
			release: mutationRelease(
				entry.name,
				{ target, weapon },
				english,
				kits.gearLocked(source)
			),
			row,
			target,
			weapon,
		});
	}
	// Two weapons can call a mutation the same ("Dash (Mutant)").
	resolveSameNames(items, (group) =>
		group.map(({ weapon }) => (weapon ? displayName(weapon.name) : ""))
	);
	return items;
}

/** What a mutation changes and needs; `record` is its weapon's. */
function mutationData(
	{ row, weapon }: MutationItem,
	sourceName: string | undefined,
	record: DraftEntity | undefined
): MutationData {
	const level = num(row.LevelRequirement);
	const chaosEnergy = num(row.ChaosEnergyCost);
	return {
		...(chaosEnergy === undefined ? {} : { chaosEnergy }),
		...(level === undefined ? {} : { level }),
		...(sourceName ? { sourceName: displayName(sourceName) } : {}),
		...(record ? { weapon: { key: record.key, kind: record.kind } } : {}),
		...(weapon ? { weaponName: displayName(weapon.name) } : {}),
	};
}

const mutationRef = (key: string): EntityRef => ({ key, kind: "mutation" });

/** Level order, as the game unlocks them. */
const byLevel = (a: MutationItem, b: MutationItem): number =>
	(num(a.row.LevelRequirement) ?? 0) - (num(b.row.LevelRequirement) ?? 0);

/**
 * Mutation records, and each weapon's list of them (GearData `mutations`).
 * Run after the gear records exist.
 */
export function buildMutations(
	data: ExtractedData,
	entities: DraftEntity[]
): DraftEntity[] {
	const gear = data.optionalTable(GEAR);
	const weapons = new Map(
		entities
			.filter((entity) => entity.kind === "weapon")
			.map((entity) => [entity.key, entity])
	);
	const items = mutationItems(data).sort(byLevel);
	const lists = new Map<DraftEntity, EntityRef[]>();
	const records = items.map((item) => {
		const record = item.weapon && weapons.get(item.weapon.key);
		const source = data.text(gear.row(str(item.row.SourceGear))?.TID);
		if (record && item.release.released) {
			lists.set(record, [...(lists.get(record) ?? []), mutationRef(item.key)]);
		}
		return draftEntity({
			data: mutationData(item, source, record),
			description: item.description,
			gameVersion: data.manifest.gameVersion,
			key: item.key,
			keywords: ["mutation", "mutant", item.weapon?.name ?? "", source ?? ""],
			kind: "mutation",
			name: item.name,
			nameKey: str(item.target?.TID),
			release: item.release,
			...(item.variant ? { variant: item.variant } : {}),
		});
	});
	for (const [weapon, mutations] of lists) {
		weapon.data = { ...(weapon.data as GearData), mutations };
		rehash(weapon);
	}
	return records;
}

import { isNotLiveKey } from "@mocodb/game-data/release";

import type { TableEntry } from "../csv";
import { GEAR } from "./creatures";
import { BATTLE_KITS } from "./kits";
import { type ExtractedData, num, str } from "./load";
import { kitName } from "./targets";

/**
 * The weapons of the current game: one per battle kit players can unlock
 * (tools/extract/README.md, "Weapons"). The game names a weapon, its icon and
 * its description in battle_kits, and its attack is the kit's Weapon row of
 * gear.csv. The older gear.csv weapon rows (EstimatedXpLevel, the progression
 * before battle kits) are no list of weapons any more: in 14.4.0 seven of the
 * sixteen kits have none, Techno Fists' row carries a never-unlock weight, and
 * a Lava Shield skin (w0004_lavashield_weapon_epic_01_a) has one of its own.
 *
 * A weapon record keeps the key of the older row that wears its kit attack's
 * prefab when there is one, so its page, history and skin links carry on
 * (WhirlwindAxe: Spinsickle, now named Storm Weaver); a kit without such a
 * row is keyed by its attack row. Either row has the attack's prefab, so the
 * models step's model for the key is the weapon's.
 */

/** One weapon players can unlock. */
export interface KitWeapon {
	/** gear.csv row of the kit's attack (battle_kits.Weapon). */
	attack: string;
	/** gear.csv row the weapon record is keyed by: an older weapon row, else the attack. */
	key: string;
	/** The kit's battle_kits row. */
	kit: TableEntry;
	/** The kit's English name (targets.ts kitName). */
	name: string;
}

const EVENT_PREFIX = "Event_";

const sameText = (a: string | undefined, b: string | undefined): boolean =>
	a !== undefined && b !== undefined && a.toUpperCase() === b.toUpperCase();

const wears = (entry: TableEntry, prefab: string | undefined): boolean =>
	prefab !== undefined && str(entry.rows[0]?.GraphicsAsset) === prefab;

/**
 * Older weapon rows: in the progression (EstimatedXpLevel), for players,
 * enabled, named in English, no event or test row and no kit's attack.
 */
function olderWeaponRows(
	data: ExtractedData,
	attacks: ReadonlySet<string>
): TableEntry[] {
	return data.optionalTable(GEAR).entries.filter(({ name, rows: [row] }) => {
		if (!row || attacks.has(name)) {
			return false;
		}
		return (
			row.Type === "Weapon" &&
			row.ForPlayer === true &&
			row.Disabled !== true &&
			num(row.EstimatedXpLevel) !== undefined &&
			data.text(row.TID) !== undefined &&
			!name.startsWith(EVENT_PREFIX) &&
			!isNotLiveKey(name)
		);
	});
}

function readKitWeapons(data: ExtractedData): KitWeapon[] {
	const gear = data.optionalTable(GEAR);
	const kits = data.optionalTable(BATTLE_KITS).entries;
	const attacks = new Set(
		kits.flatMap((kit) => {
			const attack = str(kit.rows[0]?.Weapon);
			return attack ? [attack] : [];
		})
	);
	const older = olderWeaponRows(data, attacks);
	const englishOf = (entry: TableEntry) => data.text(entry.rows[0]?.TID);
	const used = new Set<string>();
	const weapons: KitWeapon[] = [];
	for (const kit of kits) {
		const name = kitName(data, kit);
		const attack = str(kit.rows[0]?.Weapon);
		if (!(name && attack)) {
			continue;
		}
		const prefab = str(gear.row(attack)?.GraphicsAsset);
		const wearers = older.filter(
			(entry) => !used.has(entry.name) && wears(entry, prefab)
		);
		const english = englishOf(kit);
		const named = wearers.find((entry) => sameText(englishOf(entry), english));
		const key = (named ?? wearers[0])?.name ?? attack;
		if (used.has(key)) {
			continue;
		}
		used.add(key);
		weapons.push({ attack, key, kit, name });
	}
	return weapons;
}

const cache = new WeakMap<ExtractedData, Map<string, KitWeapon>>();

/**
 * The weapons players can unlock, by record key, in battle_kits order. Empty
 * for data without battle kits (before 14.x), whose weapons are the gear.csv
 * progression rows (gear.ts).
 */
export function kitWeapons(data: ExtractedData): Map<string, KitWeapon> {
	let weapons = cache.get(data);
	if (!weapons) {
		weapons = new Map(readKitWeapons(data).map((w) => [w.key, w]));
		cache.set(data, weapons);
	}
	return weapons;
}

/**
 * The icons a weapon record can show, best first: its kit's IconAsset, then
 * its own row's (art drawn before the art step drew kit icons has only that).
 */
export function weaponIconAssets(data: ExtractedData, key: string): string[] {
	const icons = [
		str(kitWeapons(data).get(key)?.kit.rows[0]?.IconAsset),
		str(data.table(GEAR).row(key)?.IconAsset),
	];
	return icons.filter((icon): icon is string => icon !== undefined);
}

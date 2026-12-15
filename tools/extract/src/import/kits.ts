import type { CsvRow, TableEntry } from "../csv";
import { GEAR } from "./creatures";
import { type ExtractedData, num, str } from "./load";

/**
 * Which battle kits players can unlock, and which records belong to a kit
 * they cannot (tools/extract/README.md, "Release gate"). The game ships the
 * kits of weapons that are not out yet next to the live ones, with English
 * names, gear rows for players, models and skins: Buzz-Kill, CPU Bomb,
 * Portable Portal, Monster Slugger, Soulstrike and the Heartspade of Draynor
 * in 14.4.0. What sets a kit players can get apart is how it is unlocked:
 *
 * - battle_kits.WeaponsmithLevel, the Weaponsmith level that unlocks it, or
 * - rows in battle_kit_levels (BattleKit = the kit), its unlock and upgrade
 *   levels (Speedshot, the starting kit, has only these).
 *
 * A kit with neither, or a Disabled one, cannot be unlocked, and nothing
 * that belongs only to such kits is released: the legacy weapon row that
 * wears the kit's prefab, the skins made for it and the dojos named after it.
 * Every 14.4.0 kit with a "MASTERY - WEAPON DOJO" event is one players can
 * unlock, and none of the others is.
 */

export const BATTLE_KITS = "csv_logic/battle_kits";
export const BATTLE_KIT_LEVELS = "csv_logic/battle_kit_levels";

/** The release blocker of a record that belongs only to kits players cannot unlock. */
export const LOCKED_KIT = "its battle kit cannot be unlocked";

/** The gear.csv columns of a kit that name gear rows (its attack and four gadgets). */
const KIT_GEAR_COLUMNS = ["Weapon", "Gear1", "Gear2", "Gear3", "Gear4"];

/** cosmetics.json `group` of a skin: "cos_" plus the lower-cased gear.csv row of its weapon. */
const GROUP_PREFIX = "cos_";

/** W00_DG_DOJO_PORTABLEPORTAL0: the word before the number names the kit. */
const DOJO_SCENE = /^W\d+_DG_DOJO_([A-Z]+)\d/;

const letters = (text: string): string =>
	text.toUpperCase().replace(/[^A-Z]/g, "");

/** What the release gates ask about battle kits. */
export interface KitAccess {
	/** Whether players can unlock the kit of this battle_kits row name. */
	canUnlock: (kit: string) => boolean;
	/** Whether a dojo scene is named after kits players cannot unlock only. */
	dojoLocked: (scene: string) => boolean;
	/**
	 * Whether a gear.csv row belongs only to kits players cannot unlock: it is
	 * a kit's attack or gadget, or a weapon row wearing a kit attack's prefab.
	 */
	gearLocked: (key: string) => boolean;
	/**
	 * Whether a weapon skin is made only for kits players cannot unlock: by
	 * its gearName, its group, else the kit name its English name carries
	 * ("Flaming Portable Portal").
	 */
	skinLocked: (row: CsvRow, english: string | undefined) => boolean;
}

/** Kit row names of battle_kit_levels. */
function levelledKits(data: ExtractedData): Set<string> {
	const kits = new Set<string>();
	for (const entry of data.optionalTable(BATTLE_KIT_LEVELS).entries) {
		for (const row of entry.rows) {
			const kit = str(row.BattleKit);
			if (kit) {
				kits.add(kit);
			}
		}
	}
	return kits;
}

const lockedWhen =
	(canUnlock: (kit: string) => boolean) =>
	(kits: Iterable<string>): boolean => {
		const list = [...kits];
		return list.length > 0 && !list.some(canUnlock);
	};

function buildKitAccess(data: ExtractedData): KitAccess {
	const gear = data.optionalTable(GEAR);
	const kits: TableEntry[] = data.optionalTable(BATTLE_KITS).entries;
	const levelled = levelledKits(data);
	const open = new Set(
		kits
			.filter(({ name, rows: [row] }) => {
				if (!row || row.Disabled === true) {
					return false;
				}
				return num(row.WeaponsmithLevel) !== undefined || levelled.has(name);
			})
			.map(({ name }) => name)
	);
	const canUnlock = (kit: string) => open.has(kit);
	const locked = lockedWhen(canUnlock);

	const add = (map: Map<string, Set<string>>, key: string, kit: string) => {
		const set = map.get(key) ?? new Set<string>();
		set.add(kit);
		map.set(key, set);
	};
	/** Kits by the gear rows they name, and by the prefab of their attack. */
	const byGear = new Map<string, Set<string>>();
	const byPrefab = new Map<string, Set<string>>();
	/** Kits by the letters of their row name and of their English name. */
	const byWord = new Map<string, Set<string>>();
	/** Kits with an English name, by that name in upper case. */
	const byEnglish = new Map<string, Set<string>>();
	for (const { name, rows } of kits) {
		const row = rows[0] ?? {};
		for (const column of KIT_GEAR_COLUMNS) {
			const key = str(row[column]);
			if (key) {
				add(byGear, key, name);
			}
		}
		const prefab = str(gear.row(str(row.Weapon))?.GraphicsAsset);
		if (prefab) {
			add(byPrefab, prefab, name);
		}
		add(byWord, letters(name), name);
		const english = data.text(row.TID);
		if (english) {
			add(byWord, letters(english), name);
			add(byEnglish, english.toUpperCase(), name);
		}
	}
	const gearByLowerKey = new Map(
		gear.entries.map((entry) => [entry.name.toLowerCase(), entry.name])
	);

	/** Kits a gear.csv row belongs to: as a kit's own row, or by its prefab. */
	const kitsOfGear = (key: string | undefined): Set<string> => {
		const out = new Set(key ? (byGear.get(key) ?? []) : []);
		const prefab = str(gear.row(key)?.GraphicsAsset);
		for (const kit of prefab ? (byPrefab.get(prefab) ?? []) : []) {
			out.add(kit);
		}
		return out;
	};

	/** Kits whose English name the text carries as whole words. */
	const kitsInName = (english: string): Set<string> => {
		const text = ` ${english.toUpperCase().replace(/[^A-Z0-9]+/g, " ")} `;
		const out = new Set<string>();
		for (const [name, named] of byEnglish) {
			const words = name.replace(/[^A-Z0-9]+/g, " ").trim();
			if (words && text.includes(` ${words} `)) {
				for (const kit of named) {
					out.add(kit);
				}
			}
		}
		return out;
	};

	return {
		canUnlock,
		dojoLocked: (scene) => {
			const word = DOJO_SCENE.exec(scene)?.[1];
			return word ? locked(byWord.get(word) ?? []) : false;
		},
		gearLocked: (key) => locked(kitsOfGear(key)),
		skinLocked: (row, english) => {
			const group = str(row.group);
			const groupGear = group?.startsWith(GROUP_PREFIX)
				? gearByLowerKey.get(group.slice(GROUP_PREFIX.length))
				: undefined;
			const linked = new Set([
				...kitsOfGear(str(row.gearName)),
				...kitsOfGear(groupGear),
			]);
			if (linked.size > 0) {
				return locked(linked);
			}
			return english ? locked(kitsInName(english)) : false;
		},
	};
}

const cache = new WeakMap<ExtractedData, KitAccess>();

/** The kit questions of one extract, worked out once. */
export function kitAccess(data: ExtractedData): KitAccess {
	let access = cache.get(data);
	if (!access) {
		access = buildKitAccess(data);
		cache.set(data, access);
	}
	return access;
}

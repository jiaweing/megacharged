import type {
	EntityRef,
	GearData,
	WeaponSkinData,
} from "@mocodb/game-data/entity";
import { isNotLiveKey } from "@mocodb/game-data/release";
import { displayName } from "@mocodb/game-data/text";

import { COSMETICS_TABLE } from "../cosmetics";
import type { CsvRow } from "../csv";
import { GEAR } from "./creatures";
import {
	type DraftEntity,
	draftEntity,
	type Release,
	rehash,
} from "./entity-factory";
import { type ExtractedData, num, str } from "./load";
import { type NamedItem, resolveSameNames } from "./same-names";

/**
 * Weapon skins, from tables/cosmetics.json (cosmetics.ts): every cosmetic
 * of slot 4 is a look for one weapon. Each released skin is a record, and so
 * is its golden variant: the game unlocks a golden copy of every skin of a
 * weapon once the weapon's overlay is unlocked or all three of its legendary
 * chaos cores are equipped ("This Overlay also unlocks Golden Variants of all
 * your Skins for this Weapon!"). The golden copy is the skin's own model in
 * the gold branch of the chaos shader (models/golden.ts); the plain look of
 * a weapon (its default skin, cos_weaponskin_01_*) is the weapon's own
 * record, so only its golden copy is a record here.
 *
 * A skin names its weapon two ways: `group` is "cos_" plus the gear.csv row
 * of the weapon the site shows (cos_healingsword, Medicine Ball), and
 * `gearName` the row of the battle kit weapon that wears it
 * (MedicineBallWeapon), whose prefab is the shown weapon's. The first that
 * finds a released weapon record links the skin to it.
 *
 * Released: enabled for players and with an English name, so no skin of an
 * unreleased shop leaks; of skins with the same name, one that names its
 * weapon is kept.
 */

/** cosmetics.json `slot` of a weapon skin. */
export const WEAPON_SKIN_SLOT = 4;
const DEFAULT_SKIN = /^cos_weaponskin_01_/;
const GROUP_PREFIX = "cos_";
export const GOLDEN_SUFFIX = "_golden";

/** cosmetics.json `rarity` to the word the game's shop uses. */
const RARITY: Readonly<Record<number, string>> = {
	1: "Epic",
	2: "Legendary",
};
const BASIC = "Basic";

const RELEASED_RULE =
	"cosmetic flags: enabled for players, has an English name";

/** The key of a skin's golden copy. */
export const goldenKey = (key: string): string => `${key}${GOLDEN_SUFFIX}`;

/** Whether a cosmetics row is a weapon skin. */
export const isWeaponSkin = (row: CsvRow | undefined): boolean =>
	num(row?.slot) === WEAPON_SKIN_SLOT;

/** Whether a skin is a weapon's plain look (its own record shows it). */
export const isDefaultSkin = (key: string): boolean => DEFAULT_SKIN.test(key);

export function skinRelease(
	key: string,
	row: CsvRow,
	hasEnglishName: boolean
): Release {
	const blockers: string[] = [];
	if (row.enabledForPlayers !== true) {
		blockers.push("not enabled for players");
	}
	if (!hasEnglishName) {
		blockers.push("no English name");
	}
	if (isNotLiveKey(key)) {
		blockers.push("test or prototype name");
	}
	return blockers.length === 0
		? { released: true, rule: RELEASED_RULE }
		: { released: false, rule: `hidden: ${blockers.join(", ")}` };
}

interface SkinItem extends NamedItem {
	row: CsvRow;
	weapon?: DraftEntity;
}

/**
 * The released weapon record a skin is for: by its group, else by the
 * prefab of its battle kit weapon.
 */
function weaponFinder(
	data: ExtractedData,
	entities: readonly DraftEntity[]
): (row: CsvRow) => DraftEntity | undefined {
	const gear = data.table(GEAR);
	const weapons = entities.filter(
		(entity) => entity.kind === "weapon" && entity.released
	);
	const byLowerKey = new Map(
		weapons.map((weapon) => [weapon.key.toLowerCase(), weapon])
	);
	const byPrefab = new Map<string, DraftEntity>();
	for (const weapon of weapons) {
		const prefab = str(gear.row(weapon.key)?.GraphicsAsset);
		if (prefab && !byPrefab.has(prefab)) {
			byPrefab.set(prefab, weapon);
		}
	}
	return (row) => {
		const group = str(row.group);
		const byGroup =
			group?.startsWith(GROUP_PREFIX) &&
			byLowerKey.get(group.slice(GROUP_PREFIX.length));
		if (byGroup) {
			return byGroup;
		}
		const kit = str(row.gearName);
		const prefab = kit ? str(gear.row(kit)?.GraphicsAsset) : undefined;
		return (
			(kit && byLowerKey.get(kit.toLowerCase())) ||
			(prefab ? byPrefab.get(prefab) : undefined)
		);
	};
}

const refOf = (entity: DraftEntity): EntityRef => ({
	key: entity.key,
	kind: entity.kind,
});

/**
 * Skin and golden records, and each weapon's list of them (GearData
 * `skins` and `goldenSkins`). Run after the gear records exist.
 */
export function buildWeaponSkins(
	data: ExtractedData,
	entities: DraftEntity[]
): DraftEntity[] {
	const table = data.optionalTable(COSMETICS_TABLE);
	const weaponOf = weaponFinder(data, entities);
	const items: SkinItem[] = [];
	for (const entry of table.entries) {
		const row = entry.rows[0];
		if (!(row && isWeaponSkin(row))) {
			continue;
		}
		const name = data.text(row.TID);
		items.push({
			key: entry.name,
			name: displayName(name ?? entry.name),
			rank: str(row.gearName) ? 1 : 0,
			release: skinRelease(entry.name, row, name !== undefined),
			row,
			weapon: weaponOf(row),
		});
	}
	resolveSameNames(items);
	const gameVersion = data.manifest.gameVersion;
	const out: DraftEntity[] = [];
	const skinsOf = new Map<
		DraftEntity,
		{ golden: EntityRef[]; plain: EntityRef[] }
	>();
	const listOf = (weapon: DraftEntity) => {
		let lists = skinsOf.get(weapon);
		if (!lists) {
			lists = { golden: [], plain: [] };
			skinsOf.set(weapon, lists);
		}
		return lists;
	};
	for (const item of items) {
		const { row, weapon } = item;
		const isDefault = isDefaultSkin(item.key);
		const rarity = RARITY[num(row.rarity) ?? 0] ?? BASIC;
		const collection = str(row.collection);
		const common = {
			...(collection && !isDefault
				? { collection: displayName(collection) }
				: {}),
			rarity,
			...(weapon ? { weapon: refOf(weapon) } : {}),
			weaponName: weapon?.name ?? (isDefault ? item.name : undefined),
		};
		const keywords = ["skin", "cosmetic", weapon?.name ?? "", collection ?? ""];
		const plainKey = item.key;
		const golden = draftEntity({
			data: {
				...common,
				...(isDefault ? {} : { base: { key: plainKey, kind: "weaponSkin" } }),
				golden: true,
			} satisfies WeaponSkinData,
			gameVersion,
			key: goldenKey(plainKey),
			keywords: [...keywords, "golden", "gold"],
			kind: "weaponSkin",
			name: `${item.name} (Golden)`,
			nameKey: str(row.TID),
			release: item.release.released
				? {
						released: true,
						rule: `golden variant of a released skin (${RELEASED_RULE})`,
					}
				: item.release,
		});
		if (!isDefault) {
			out.push(
				draftEntity({
					data: {
						...common,
						goldenVariant: { key: golden.key, kind: "weaponSkin" },
					} satisfies WeaponSkinData,
					gameVersion,
					key: plainKey,
					keywords,
					kind: "weaponSkin",
					name: item.name,
					nameKey: str(row.TID),
					release: item.release,
				})
			);
		}
		out.push(golden);
		if (weapon && item.release.released) {
			const lists = listOf(weapon);
			if (!isDefault) {
				lists.plain.push({ key: plainKey, kind: "weaponSkin" });
			}
			lists.golden.push({ key: golden.key, kind: "weaponSkin" });
		}
	}
	for (const [weapon, lists] of skinsOf) {
		const gearData = weapon.data as GearData;
		weapon.data = {
			...gearData,
			...(lists.golden.length > 0 ? { goldenSkins: lists.golden } : {}),
			...(lists.plain.length > 0 ? { skins: lists.plain } : {}),
		};
		rehash(weapon);
	}
	return out;
}

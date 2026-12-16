import type {
	CosmeticSource,
	EntityRef,
	GearData,
	WeaponSkinData,
} from "@mocodb/game-data/entity";
import { isNotLiveKey } from "@mocodb/game-data/release";
import { displayName } from "@mocodb/game-data/text";

import { COSMETICS_TABLE } from "../cosmetics";
import type { CsvRow } from "../csv";
import { cosmeticSources } from "./cosmetic-sources";
import { GEAR } from "./creatures";
import {
	type DraftEntity,
	draftEntity,
	type Release,
	rehash,
} from "./entity-factory";
import { kitAccess, LOCKED_KIT } from "./kits";
import { type ExtractedData, num, str } from "./load";
import { type NamedItem, resolveSameNames } from "./same-names";

/**
 * Weapon skins, from tables/cosmetics.json (cosmetics.ts): every cosmetic
 * of slot 4 is a look for one weapon. Each released skin is a record, and so
 * is its golden variant: the game unlocks a golden copy of every skin of a
 * weapon once the weapon's overlay is unlocked or all three of its legendary
 * chaos cores are equipped ("This Overlay also unlocks Golden Variants of all
 * your Skins for this Weapon!"). The golden copy is the skin's own model
 * under the golden branch of the game's main shader (models/golden.ts); the plain look of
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
 * unreleased shop leaks, and not made only for battle kits players cannot
 * unlock (kits.ts), so no skin of an unreleased weapon leaks; of skins with
 * the same name, one that names its weapon is kept.
 *
 * A skin record carries where the game gives the skin out, when its files
 * say (cosmetic-sources.ts); a golden copy has none of its own.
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
/** A skin set's English name (its Merch Drop) is this text id plus `collection`. */
const SET_TID = "TID_SKIN_SET_";

const RELEASED_RULE =
	"cosmetic flags: enabled for players, has an English name";

/** A cosmetic's rarity in the words of the game's shop. */
export const cosmeticRarity = (row: CsvRow): string =>
	RARITY[num(row.rarity) ?? 0] ?? BASIC;

/** The English name of a cosmetic's set, else its code. */
export function skinSet(data: ExtractedData, row: CsvRow): string | undefined {
	const set = str(row.collection);
	return set ? displayName(data.text(`${SET_TID}${set}`) ?? set) : undefined;
}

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
	hasEnglishName: boolean,
	/** The skin is made only for battle kits players cannot unlock (kits.ts). */
	kitLocked = false
): Release {
	const blockers: string[] = [];
	if (row.enabledForPlayers !== true) {
		blockers.push("not enabled for players");
	}
	if (kitLocked) {
		blockers.push(LOCKED_KIT);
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

/** The weapon skins of the cosmetics table, named and linked to a weapon. */
function skinItems(
	data: ExtractedData,
	entities: readonly DraftEntity[]
): SkinItem[] {
	const weaponOf = weaponFinder(data, entities);
	const kits = kitAccess(data);
	const items: SkinItem[] = [];
	for (const entry of data.optionalTable(COSMETICS_TABLE).entries) {
		const [row] = entry.rows;
		if (!(row && isWeaponSkin(row))) {
			continue;
		}
		const name = data.text(row.TID);
		items.push({
			key: entry.name,
			name: displayName(name ?? entry.name),
			rank: str(row.gearName) ? 1 : 0,
			release: skinRelease(
				entry.name,
				row,
				name !== undefined,
				kits.skinLocked(row, name)
			),
			row,
			weapon: weaponOf(row),
		});
	}
	resolveSameNames(items);
	return items;
}

const GOLDEN_RELEASE: Release = {
	released: true,
	rule: `golden variant of a released skin (${RELEASED_RULE})`,
};

const skinRef = (key: string): EntityRef => ({ key, kind: "weaponSkin" });

/** A skin's golden record, and its plain record unless it is a weapon's default look. */
function skinRecords(
	item: SkinItem,
	data: ExtractedData,
	sources: CosmeticSource[] | undefined
): DraftEntity[] {
	const { gameVersion } = data.manifest;
	const { row, weapon } = item;
	const isDefault = isDefaultSkin(item.key);
	const collection = isDefault ? undefined : skinSet(data, row);
	const common = {
		...(collection ? { collection } : {}),
		rarity: cosmeticRarity(row),
		...(weapon ? { weapon: refOf(weapon) } : {}),
		weaponName: weapon?.name ?? (isDefault ? item.name : undefined),
	};
	const keywords = ["skin", "cosmetic", weapon?.name ?? "", collection ?? ""];
	const shared = {
		gameVersion,
		kind: "weaponSkin" as const,
		nameKey: str(row.TID),
	};
	const golden = draftEntity({
		...shared,
		data: {
			...common,
			...(isDefault ? {} : { base: skinRef(item.key) }),
			golden: true,
		} satisfies WeaponSkinData,
		key: goldenKey(item.key),
		keywords: [...keywords, "golden", "gold"],
		name: `${item.name} (Golden)`,
		release: item.release.released ? GOLDEN_RELEASE : item.release,
	});
	if (isDefault) {
		return [golden];
	}
	const plain = draftEntity({
		...shared,
		data: {
			...common,
			goldenVariant: skinRef(golden.key),
			...(sources && sources.length > 0 ? { sources } : {}),
		} satisfies WeaponSkinData,
		key: item.key,
		keywords,
		name: item.name,
		release: item.release,
	});
	return [plain, golden];
}

/**
 * Skin and golden records, and each weapon's list of them (GearData
 * `skins` and `goldenSkins`). Run after the gear records exist.
 */
export function buildWeaponSkins(
	data: ExtractedData,
	entities: DraftEntity[]
): DraftEntity[] {
	const out: DraftEntity[] = [];
	const lists = new Map<
		DraftEntity,
		{ golden: EntityRef[]; plain: EntityRef[] }
	>();
	const sources = cosmeticSources(data);
	for (const item of skinItems(data, entities)) {
		const records = skinRecords(item, data, sources.get(item.key));
		out.push(...records);
		if (!(item.weapon && item.release.released)) {
			continue;
		}
		const list = lists.get(item.weapon) ?? { golden: [], plain: [] };
		lists.set(item.weapon, list);
		for (const record of records) {
			const golden = (record.data as WeaponSkinData).golden === true;
			(golden ? list.golden : list.plain).push(skinRef(record.key));
		}
	}
	for (const [weapon, list] of lists) {
		weapon.data = {
			...(weapon.data as GearData),
			...(list.golden.length > 0 ? { goldenSkins: list.golden } : {}),
			...(list.plain.length > 0 ? { skins: list.plain } : {}),
		};
		rehash(weapon);
	}
	return out;
}

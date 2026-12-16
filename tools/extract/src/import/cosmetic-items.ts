import type { CosmeticData, CosmeticSource } from "@mocodb/game-data/entity";
import { KIND_INFO } from "@mocodb/game-data/kinds";
import { displayName } from "@mocodb/game-data/text";

import { COSMETICS_TABLE } from "../cosmetics";
import type { CsvRow } from "../csv";
import { CHARACTERS } from "./characters";
import { cosmeticSources } from "./cosmetic-sources";
import { type DraftEntity, draftEntity, type Release } from "./entity-factory";
import { kitAccess } from "./kits";
import { type ExtractedData, num, str } from "./load";
import { type NamedItem, resolveSameNames } from "./same-names";
import { cosmeticRarity, skinRelease, skinSet } from "./weapon-skins";

/**
 * Outfits and rides, from tables/cosmetics.json (cosmetics.ts): the game's
 * wardrobe slots OUTFIT (rows without a `slot`) and RIDE (slot -2). Each
 * released item is a record with its rarity, its set (the game's Merch Drop)
 * and where the game gives it out (cosmetic-sources.ts).
 *
 * Released: the weapon skin rule (enabled for players, an English name, not
 * a test name, not made only for battle kits players cannot unlock), and an
 * English name longer than one letter (two unfinished rides are named "a"
 * and "b"). An outfit also needs its model (`GraphicsAsset`). A ride needs
 * its ride character: the characters.csv row of type Mount that its
 * `gearName`, else its own name without "cos_", names, with a model; rides
 * the game has no character for yet stay hidden. Of items with the same
 * name, one is kept (the male, female and neutral cuts of some outfits), one
 * the files say how to get first.
 */

export type CosmeticKind = "outfit" | "ride";

/** cosmetics.json `slot` of a ride; an outfit's row has no slot (slot 0). */
export const RIDE_SLOT = -2;
const OUTFIT_SLOT = 0;
const MOUNT_TYPE = "Mount";
const ITEM_PREFIX = "cos_";
const MIN_NAME_LENGTH = 2;
/** The "hidden: " start of a release rule, cut before adding more blockers. */
const HIDDEN_RULE = /^hidden: /;

/** The record kind of a cosmetics row, when the site shows its slot. */
export function cosmeticKind(
	row: CsvRow | undefined
): CosmeticKind | undefined {
	if (!row) {
		return;
	}
	const slot = num(row.slot) ?? OUTFIT_SLOT;
	if (slot === OUTFIT_SLOT) {
		return "outfit";
	}
	return slot === RIDE_SLOT ? "ride" : undefined;
}

/**
 * The prefab of a ride's character: the Mount row of characters.csv its
 * `gearName` names, else the row of its own name without "cos_".
 */
export function rideCharacterPrefab(
	data: ExtractedData,
	key: string,
	row: CsvRow
): string | undefined {
	const characters = data.optionalTable(CHARACTERS);
	for (const name of [
		str(row.gearName),
		key.startsWith(ITEM_PREFIX) ? key.slice(ITEM_PREFIX.length) : undefined,
	]) {
		const character = characters.row(name);
		const prefab = str(character?.GraphicsAsset);
		if (character && str(character.CharacterType) === MOUNT_TYPE && prefab) {
			return prefab;
		}
	}
}

/**
 * The prefab a released outfit or ride is drawn from: an outfit's own
 * model, a ride's character.
 */
export function cosmeticPrefab(
	data: ExtractedData,
	key: string,
	row: CsvRow
): string | undefined {
	const kind = cosmeticKind(row);
	if (kind === "outfit") {
		return str(row.GraphicsAsset);
	}
	return kind === "ride" ? rideCharacterPrefab(data, key, row) : undefined;
}

export function cosmeticRelease(
	data: ExtractedData,
	key: string,
	row: CsvRow,
	locked: (row: CsvRow, english: string | undefined) => boolean
): Release {
	const english = data.text(row.TID);
	const base = skinRelease(
		key,
		row,
		english !== undefined,
		locked(row, english)
	);
	const blockers = base.released ? [] : [base.rule.replace(HIDDEN_RULE, "")];
	if (english !== undefined && english.trim().length < MIN_NAME_LENGTH) {
		blockers.push("placeholder English name");
	}
	if (!cosmeticPrefab(data, key, row)) {
		blockers.push(
			cosmeticKind(row) === "ride"
				? "no ride character in the game files"
				: "no model"
		);
	}
	return blockers.length === 0
		? base
		: { released: false, rule: `hidden: ${blockers.join(", ")}` };
}

interface CosmeticItem extends NamedItem {
	kind: CosmeticKind;
	row: CsvRow;
	sources: CosmeticSource[];
}

/** Every outfit and ride in table order, with its release decision. */
function cosmeticItems(data: ExtractedData): CosmeticItem[] {
	const kits = kitAccess(data);
	const sources = cosmeticSources(data);
	const items: Record<CosmeticKind, CosmeticItem[]> = { outfit: [], ride: [] };
	for (const entry of data.optionalTable(COSMETICS_TABLE).entries) {
		const [row] = entry.rows;
		const kind = cosmeticKind(row);
		if (!(row && kind)) {
			continue;
		}
		const found = sources.get(entry.name) ?? [];
		items[kind].push({
			key: entry.name,
			kind,
			name: displayName(data.text(row.TID) ?? entry.name),
			rank: found.length > 0 ? 1 : 0,
			release: cosmeticRelease(data, entry.name, row, kits.skinLocked),
			row,
			sources: found,
		});
	}
	for (const list of Object.values(items)) {
		resolveSameNames(list);
	}
	return [...items.outfit, ...items.ride];
}

/** A shown outfit or ride with the prefab its model is made from. */
export interface CosmeticModel {
	kind: CosmeticKind;
	prefab: string;
}

/**
 * The shown outfits and rides with their prefab, in table order (for the
 * models step): the import's own release rule, so no model is made of a
 * hidden item.
 */
export function cosmeticModels(
	data: ExtractedData
): Map<string, CosmeticModel> {
	const out = new Map<string, CosmeticModel>();
	for (const item of cosmeticItems(data)) {
		const prefab = cosmeticPrefab(data, item.key, item.row);
		if (item.release.released && prefab) {
			out.set(item.key, { kind: item.kind, prefab });
		}
	}
	return out;
}

/** Outfit and ride records, with where the game gives each out. */
export function buildCosmetics(data: ExtractedData): DraftEntity[] {
	return cosmeticItems(data).map((item) => cosmeticRecord(data, item));
}

function cosmeticRecord(data: ExtractedData, item: CosmeticItem): DraftEntity {
	const collection = skinSet(data, item.row);
	return draftEntity({
		data: {
			...(collection ? { collection } : {}),
			rarity: cosmeticRarity(item.row),
			...(item.sources.length > 0 ? { sources: item.sources } : {}),
		} satisfies CosmeticData,
		gameVersion: data.manifest.gameVersion,
		key: item.key,
		keywords: [
			KIND_INFO[item.kind].label,
			"cosmetic",
			...(item.kind === "ride" ? ["mount"] : []),
			collection ?? "",
		],
		kind: item.kind,
		name: item.name,
		nameKey: str(item.row.TID),
		release: item.release,
		...(item.variant ? { variant: item.variant } : {}),
	});
}

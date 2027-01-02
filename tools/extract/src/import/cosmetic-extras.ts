import type { CosmeticData, CosmeticSource } from "@mocodb/game-data/entity";
import { KIND_INFO } from "@mocodb/game-data/kinds";
import { cleanGameText } from "@mocodb/game-data/text";

import { COSMETICS_TABLE } from "../cosmetics";
import type { CsvRow } from "../csv";
import { cosmeticSources } from "./cosmetic-sources";
import { GEAR } from "./creatures";
import { type DraftEntity, draftEntity } from "./entity-factory";
import { kitAccess } from "./kits";
import { type ExtractedData, num, str } from "./load";
import { type NamedItem, resolveSameNames } from "./same-names";
import { cosmeticRarity, skinRelease, skinSet } from "./weapon-skins";

/**
 * Emotes and player titles, the cosmetics without a model of their own, from
 * tables/cosmetics.json (cosmetics.ts):
 *
 * - emotes (slot -1): `gearName` is the gear.csv row of type Emote, whose
 *   SubType says what it is (Emote, Gesture, Text or Spray) and whose
 *   IconAsset is its picture (art-links.ts);
 * - titles (slot -4): `playerTitle` is the player_titles.csv row with its
 *   English name (TID) and the colour the game writes it in (Color).
 *
 * Released by the weapon skin rule (weapon-skins.ts skinRelease); of items
 * with the same name one is kept, one the files say how to get first.
 */

export const PLAYER_TITLES = "csv_logic/player_titles";

/** cosmetics.json `slot` of each kind. */
export const EMOTE_SLOT = -1;
export const TITLE_SLOT = -4;

/** "0xffd3d3d3": alpha, red, green, blue. */
const GAME_COLOR = /^0x[0-9a-f]{2}([0-9a-f]{6})$/i;

type ExtraKind = "emote" | "title";

interface ExtraItem extends NamedItem {
	facts: Pick<CosmeticData, "color" | "emoteType">;
	kind: ExtraKind;
	nameKey?: string;
	row: CsvRow;
	sources: CosmeticSource[];
}

const KIND_BY_SLOT: Readonly<Record<number, ExtraKind>> = {
	[EMOTE_SLOT]: "emote",
	[TITLE_SLOT]: "title",
};

/** "0xffd3d3d3" to "#d3d3d3". */
export const titleColor = (value: unknown): string | undefined => {
	const match = typeof value === "string" ? GAME_COLOR.exec(value) : null;
	return match?.[1] ? `#${match[1].toLowerCase()}` : undefined;
};

/** What the row's own table says: its English name's key, and its facts. */
function factsOf(
	data: ExtractedData,
	kind: ExtraKind,
	row: CsvRow
): Pick<ExtraItem, "facts" | "nameKey"> {
	if (kind === "emote") {
		const emoteType = str(
			data.optionalTable(GEAR).row(str(row.gearName))?.SubType
		);
		return { facts: emoteType ? { emoteType } : {}, nameKey: str(row.TID) };
	}
	const title = data.optionalTable(PLAYER_TITLES).row(str(row.playerTitle));
	const color = titleColor(title?.Color);
	return { facts: color ? { color } : {}, nameKey: str(title?.TID) };
}

/** Every emote and title in table order, with its release decision. */
function extraItems(data: ExtractedData): ExtraItem[] {
	const kits = kitAccess(data);
	const sources = cosmeticSources(data);
	const items: Record<ExtraKind, ExtraItem[]> = { emote: [], title: [] };
	for (const entry of data.optionalTable(COSMETICS_TABLE).entries) {
		const [row] = entry.rows;
		const kind = row ? KIND_BY_SLOT[num(row.slot) ?? 0] : undefined;
		if (!(row && kind)) {
			continue;
		}
		const { facts, nameKey } = factsOf(data, kind, row);
		const english = data.text(nameKey);
		const found = sources.get(entry.name) ?? [];
		items[kind].push({
			facts,
			key: entry.name,
			kind,
			name: cleanGameText(english ?? entry.name),
			nameKey,
			rank: found.length > 0 ? 1 : 0,
			release: skinRelease(
				entry.name,
				row,
				english !== undefined,
				kits.skinLocked(row, english)
			),
			row,
			sources: found,
		});
	}
	resolveSameNames(items.emote);
	resolveSameNames(items.title);
	return [...items.emote, ...items.title];
}

/** Emote and player title records, with where the game gives each out. */
export function buildCosmeticExtras(data: ExtractedData): DraftEntity[] {
	return extraItems(data).map((item) => {
		const collection = skinSet(data, item.row);
		return draftEntity({
			data: {
				...(collection ? { collection } : {}),
				...item.facts,
				rarity: cosmeticRarity(item.row),
				...(item.sources.length > 0 ? { sources: item.sources } : {}),
			} satisfies CosmeticData,
			// The few names in capitals are short forms ("GG!", "MVP").
			gameCase: true,
			gameVersion: data.manifest.gameVersion,
			key: item.key,
			keywords: [
				KIND_INFO[item.kind].label,
				"cosmetic",
				item.facts.emoteType ?? "",
				collection ?? "",
			],
			kind: item.kind,
			name: item.name,
			nameKey: item.nameKey,
			release: item.release,
		});
	});
}

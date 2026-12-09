import type { CsvRow } from "../csv";
import { CHARACTERS } from "./characters";
import { dropIcon } from "./drop-icon";
import { type ExtractedData, str } from "./load";

/**
 * Chaos monsters (characters.csv IsChaosMonster) have no item icon of their
 * own: they drop the ChaosInvader loot profiles, which have no picture. The
 * game builds each one on a base monster, and the data says which:
 * - its model is the base monster's prefab with "_chaos" in place of the
 *   variant (GraphicsAsset sc3d/pf_dragonling_raidbossdoublehead_chaos next
 *   to Heavy Scorcher's sc3d/pf_dragonling_raidbossdoublehead_base);
 * - its map event type is the base's with "Chaos_" in front (Chaos_Smasher
 *   and Smasher);
 * - its English name is the base's with "Chaos " in front.
 * Its icon is the base monster's icon with the game's own chaos monster map
 * sign (ui.sc icon_map_event_chaos_monsters) on top. A chaos monster whose
 * base has no icon either shows the chaos sign alone.
 */

export const CHAOS_BADGE = "ui.sc#icon_map_event_chaos_monsters";
const CHAOS_MARK = "+chaos";
const CHAOS_EVENT = "Chaos_";
const CHAOS_NAME = "chaos ";
const CHAOS_PREFAB = "_chaos";
const PREFAB_DIR = /^sc3d\//;

/** Sprite id of a chaos icon: the base icon with the sign, or the sign alone. */
export const chaosIconId = (baseIcon: string | undefined): string =>
	baseIcon ? `${baseIcon}${CHAOS_MARK}` : CHAOS_BADGE;

/** The base icon a chaos icon id is drawn on (undefined for the sign alone). */
export const chaosIconBase = (id: string): string | undefined =>
	id.endsWith(CHAOS_MARK) ? id.slice(0, -CHAOS_MARK.length) : undefined;

export const isChaosRow = (row: CsvRow | undefined): boolean =>
	row?.IsChaosMonster === true;

const prefabOf = (row: CsvRow): string | undefined =>
	str(row.GraphicsAsset)?.toLowerCase().replace(PREFAB_DIR, "");

/** "pf_dragonling_raidbossdoublehead" of "sc3d/pf_..._chaos". */
const chaosStem = (row: CsvRow): string | undefined => {
	const prefab = prefabOf(row);
	return prefab?.endsWith(CHAOS_PREFAB)
		? prefab.slice(0, -CHAOS_PREFAB.length)
		: undefined;
};

const englishName = (data: ExtractedData, row: CsvRow): string | undefined =>
	data.text(row.TID)?.trim().toLowerCase();

export interface ChaosBase {
	/** characters.csv name of the base monster, if the data names one. */
	base?: string;
	/** Item icon of the base monster, if it has one. */
	baseIcon?: string;
	/** Sprite id of the chaos icon (chaosIconId). */
	icon: string;
}

interface Candidate {
	icon?: string;
	name: string;
	order: number;
	score: number;
}

/** "CatStrongMelee2" of "CatStrongMelee2_Chaos" and "CatStrongMelee2_Chaos_Small". */
const CHAOS_CHARACTER = /^(.+)_Chaos(?:_|$)/;

/**
 * How well a plain character fits as the base of a chaos one. It must share
 * the model, the English name or the character name; then it scores for
 * each of: the same map event type (+4), the same English name (+4), the
 * same character name (+4), the base model itself rather than a variant of
 * it (+2), a map event type at all (+1).
 */
function score(
	data: ExtractedData,
	chaos: { name: string; row: CsvRow; stem?: string },
	name: string,
	row: CsvRow
): number | undefined {
	const { stem } = chaos;
	const prefab = prefabOf(row);
	const sameModel =
		stem !== undefined &&
		prefab !== undefined &&
		(prefab === stem || prefab.startsWith(`${stem}_`));
	const chaosName = englishName(data, chaos.row);
	const sameName =
		chaosName?.startsWith(CHAOS_NAME) === true &&
		englishName(data, row) === chaosName.slice(CHAOS_NAME.length);
	const sameCharacter = CHAOS_CHARACTER.exec(chaos.name)?.[1] === name;
	if (!(sameModel || sameName || sameCharacter)) {
		return;
	}
	const chaosEvent = str(chaos.row.EventType);
	const event = str(row.EventType);
	const sameEvent =
		event !== undefined &&
		(chaosEvent === `${CHAOS_EVENT}${event}` || chaosEvent === event);
	return (
		(sameEvent ? 4 : 0) +
		(sameName ? 4 : 0) +
		(sameCharacter ? 4 : 0) +
		(prefab === stem || prefab === `${stem}_base` ? 2 : 0) +
		(event ? 1 : 0)
	);
}

/** Best first: the higher score, then a base with an icon, then table order. */
const better = (a: Candidate, b: Candidate): number =>
	b.score - a.score ||
	Number(Boolean(b.icon)) - Number(Boolean(a.icon)) ||
	a.order - b.order;

/**
 * The icon of the base, or of another variant of the same monster (the same
 * English name) when the base itself drops nothing with a picture.
 */
function baseIconOf(
	data: ExtractedData,
	best: Candidate,
	candidates: Candidate[]
): string | undefined {
	if (best.icon) {
		return best.icon;
	}
	const table = data.table(CHARACTERS);
	const name = englishName(data, table.row(best.name) ?? {});
	return candidates.find(
		(other) =>
			other.icon && name && englishName(data, table.row(other.name) ?? {}) === name
	)?.icon;
}

const basesByData = new WeakMap<ExtractedData, Map<string, ChaosBase>>();

/** The base monster and icon of every chaos character, by character name. */
export function chaosBases(data: ExtractedData): Map<string, ChaosBase> {
	const known = basesByData.get(data);
	if (known) {
		return known;
	}
	const entries = data.table(CHARACTERS).entries;
	const plain = entries.filter((entry) => !isChaosRow(entry.rows[0]));
	const bases = new Map<string, ChaosBase>();
	for (const entry of entries) {
		const chaos = entry.rows[0];
		if (!(chaos && isChaosRow(chaos))) {
			continue;
		}
		const own = { name: entry.name, row: chaos, stem: chaosStem(chaos) };
		const candidates: Candidate[] = [];
		for (const [order, other] of plain.entries()) {
			const points = score(data, own, other.name, other.rows[0] ?? {});
			if (points !== undefined) {
				const icon = dropIcon(data, other.name);
				candidates.push({ icon, name: other.name, order, score: points });
			}
		}
		const best = candidates.sort(better)[0];
		const baseIcon = best ? baseIconOf(data, best, candidates) : undefined;
		bases.set(entry.name, {
			base: best?.name,
			baseIcon,
			icon: chaosIconId(baseIcon),
		});
	}
	basesByData.set(data, bases);
	return bases;
}

/** Sprite id of the chaos icon of a character, if it is a chaos monster. */
export const chaosIcon = (
	data: ExtractedData,
	character: string | undefined
): string | undefined =>
	character ? chaosBases(data).get(character)?.icon : undefined;

/** Sprite ids of every chaos icon the data needs (chaosIconId), sorted. */
export function chaosIconIds(data: ExtractedData): string[] {
	return [
		...new Set([...chaosBases(data).values()].map((base) => base.icon)),
	].sort();
}

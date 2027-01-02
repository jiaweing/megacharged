import { COSMETICS_TABLE } from "../cosmetics";
import { EMOTE_SLOT } from "./cosmetic-extras";
import { GEAR } from "./creatures";
import { type ExtractedData, num, str } from "./load";

/**
 * The pictures of emotes. gear.csv gives an emote without a picture of its
 * own the picture of another one ("Baited" has the one of "Disguised") or an
 * empty speech bubble, which would show the wrong emote. So a picture that
 * several emotes name belongs to:
 *
 * - the one it is named after (`sc/ui.sc#<gear row>`), and no other;
 * - else all of them when they are one effect in several colours
 *   (EmoteVFXHearts1 and EmoteVFXHearts2);
 * - else none.
 */

const COLOUR_NUMBER = /\d+$/;

const sameEffect = (rows: string[]): boolean =>
	new Set(rows.map((row) => row.replace(COLOUR_NUMBER, ""))).size === 1;

/** The gear.csv rows, of those that name `icon`, it is a picture of. */
function ownersOf(icon: string, rows: string[]): string[] {
	if (rows.length < 2) {
		return rows;
	}
	const named = icon.split("#").at(-1)?.toLowerCase();
	const own = rows.filter((row) => row.toLowerCase() === named);
	if (own.length > 0) {
		return own;
	}
	return sameEffect(rows) ? rows : [];
}

const iconsByData = new WeakMap<ExtractedData, Map<string, string>>();

/** The IconAsset of each emote's gear.csv row that is a picture of it. */
export function emoteIcons(data: ExtractedData): Map<string, string> {
	const known = iconsByData.get(data);
	if (known) {
		return known;
	}
	const gear = data.optionalTable(GEAR);
	const rowsByIcon = new Map<string, Set<string>>();
	for (const { rows } of data.optionalTable(COSMETICS_TABLE).entries) {
		const [item] = rows;
		const row = num(item?.slot) === EMOTE_SLOT && str(item?.gearName);
		const icon = row && str(gear.row(row)?.IconAsset);
		if (row && icon) {
			rowsByIcon.set(icon, (rowsByIcon.get(icon) ?? new Set()).add(row));
		}
	}
	const icons = new Map<string, string>();
	for (const [icon, rows] of rowsByIcon) {
		for (const row of ownersOf(icon, [...rows])) {
			icons.set(row, icon);
		}
	}
	iconsByData.set(data, icons);
	return icons;
}

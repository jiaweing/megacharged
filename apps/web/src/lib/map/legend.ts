import { categoryType, type MarkerType } from "./marker-types";
import {
	CATEGORIES,
	type Category,
	type Glyph,
	type Stage,
	type StageGroup,
} from "./model";

/**
 * The legend of a map: one row per category that has something on this map,
 * in the order of CATEGORIES, and under it each thing with the same group the
 * pins draw their picture from. Built from the stage alone, so a row exists
 * only where the map has a marker, and every marker's group is in a row.
 */
export interface LegendRow {
	cat: Category;
	/** Spots of the category on this map: the pins of one shared spawn zone count once. */
	count: number;
	/** The category's sign: the sign of its lead type in the type table. */
	glyph?: Glyph;
	groups: StageGroup[];
	/** The lead type, whose sign the row shows (`data-marker-type` hook). */
	type: MarkerType;
}

export function legendRows(
	stage: Pick<Stage, "glyphs" | "groups" | "shared">
): LegendRow[] {
	const rows: LegendRow[] = [];
	for (const cat of CATEGORIES) {
		const groups = stage.groups.filter((group) => group.cat === cat);
		// A spot that can spawn several creatures has a pin for each and counts once.
		const count =
			groups.reduce((sum, group) => sum + group.count, 0) -
			(stage.shared?.[cat] ?? 0);
		if (count > 0) {
			rows.push({
				cat,
				count,
				glyph: stage.glyphs[cat],
				groups,
				type: categoryType(cat),
			});
		}
	}
	return rows;
}

import type { EntitySummary } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { shelfSort, statNumber } from "@mocodb/game-data/stats/registry";

import { recordPicture } from "@/components/records/record-art";

/**
 * The pictures a tile of the browse index shows for its kind: a few records
 * of the kind, the strongest first where the kind has a stat to sort by (the
 * bosses with the most health), as their 3D still or game art.
 */

/** How many pictures a tile of the browse index shows. */
export const FACES = 3;

export interface KindFace {
	/** Tiny blurred still (data URL), shown under it while it loads. */
	blur?: string;
	/** Main colour of the still, shown under it while it loads. */
	color?: string;
	name: string;
	/** Absolute URL of the 1x still, icon or cover. */
	src: string;
	srcSet?: string;
	/** A 3D still, not 2D art. */
	still: boolean;
	/** A wide scene (a map cover): one fills the tile. */
	wide: boolean;
}

export type KindFaces = Partial<Record<EntityKind, KindFace[]>>;

const CHAOS_PREFIX = /^chaos /i;

const faceOf = (record: EntitySummary): KindFace | undefined => {
	const picture = recordPicture(record);
	if (picture.kind === "sign" || !picture.src) {
		return;
	}
	return {
		blur: picture.blur,
		color: picture.color,
		name: record.name,
		src: picture.src,
		srcSet: picture.srcSet,
		still: picture.kind === "still",
		wide: picture.wide === true,
	};
};

/**
 * The faces of one kind: 3D stills when the kind has enough of them, else
 * any of its art; one wide cover when the kind's art is map covers. A record
 * whose name or picture is already shown is skipped, so the chaos variant of
 * a boss does not sit beside it twice.
 */
export function kindFaces(
	kind: EntityKind,
	items: readonly EntitySummary[]
): KindFace[] {
	const sort = shelfSort(kind, items);
	const ordered = sort
		? [...items].sort(
				(a, b) =>
					statNumber(b.stats, sort.source) - statNumber(a.stats, sort.source)
			)
		: items;
	const all = ordered
		.map(faceOf)
		.filter((face): face is KindFace => face !== undefined);
	const stills = all.filter((face) => face.still);
	const pool = stills.length >= FACES ? stills : all;
	const wide = pool.find((face) => face.wide);
	if (wide && pool.every((face) => face.wide || !face.still)) {
		return [wide];
	}
	const faces: KindFace[] = [];
	const seen = new Set<string>();
	for (const face of pool) {
		const key = face.name.replace(CHAOS_PREFIX, "").toLowerCase();
		if (face.wide || seen.has(key) || seen.has(face.src)) {
			continue;
		}
		seen.add(key);
		seen.add(face.src);
		faces.push(face);
		if (faces.length === FACES) {
			break;
		}
	}
	return faces;
}

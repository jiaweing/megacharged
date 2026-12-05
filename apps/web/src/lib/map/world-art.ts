import type { EntityDetail, EntitySummary } from "@mocodb/game-data/api";
import type { AreaData } from "@mocodb/game-data/entity";

import { bandCoverOf, coverUrlOf, iconUrlOf } from "@/lib/asset";

type Loaded = EntityDetail | null | undefined;

const markersOf = (detail: Loaded): number =>
	(detail?.data as AreaData | undefined)?.map?.markers.length ?? 0;

/** The game's pictures a world page shows. */
export interface WorldArt {
	/** Picture for the band at the top of the page. */
	bandCover?: string;
	/** Scenic picture of each area, by slug. */
	covers: Map<string, string>;
	/** Game icon of each creature, by "kind:slug". */
	icons: Map<string, string>;
}

/**
 * Gathers the pictures of a world page from what the page loaded anyway: the
 * world, its areas, and the lists of bosses and monsters.
 */
export function worldArt(
	world: EntityDetail,
	areas: Loaded[],
	creatures: EntitySummary[]
): WorldArt {
	const covers = new Map<string, string>();
	for (const detail of areas) {
		const cover = coverUrlOf(detail ?? undefined);
		if (detail && cover) {
			covers.set(detail.slug, cover);
		}
	}
	const icons = new Map<string, string>();
	for (const item of creatures) {
		const icon = iconUrlOf(item, 96);
		if (icon) {
			icons.set(`${item.kind}:${item.slug}`, icon);
		}
	}
	// The world's own picture is too small for a band, so its busiest area stands in.
	const bandCover =
		bandCoverOf(world) ??
		[...areas]
			.sort((a, b) => markersOf(b) - markersOf(a))
			.map((detail) => bandCoverOf(detail ?? undefined))
			.find(Boolean);
	return { bandCover, covers, icons };
}

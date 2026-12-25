import type { EntitySummary } from "@mocodb/game-data/api";
import type { StillArt } from "@mocodb/game-data/art";
import { CARD_ART_KINDS } from "@mocodb/game-data/card-art";
import { STILL_PIXELS } from "@mocodb/game-data/still-render";

import { assetUrl, coverUrlOf, iconUrlOf } from "@/lib/asset";
import type { Glyph } from "@/lib/map/model";

/**
 * What the picture of a record card shows, decided once for rows and grid
 * cards: the 3D still (with its live model) when the record has a model,
 * else the record's own 2D art, else the still of the creature it is fought
 * against (a dojo), else the art of the record a questline, story quest or
 * campaign links (`cardArt`: its boss, place, character or reward), else
 * the sign of its kind. A questline, story quest or campaign without any of
 * those is a text tile: no picture slot at all, never the empty sign.
 */

/** A record as lists get it from the API (GET /api/entities/:kind). */
export type RecordItem = EntitySummary;

/**
 * "still": 3D still and live model. "art": the game's 2D art. "sign": the
 * kind's sign. "text": no picture; the card shows its name and facts only.
 */
export type MediaKind = "still" | "art" | "sign" | "text";

export interface RecordPicture {
	/** Tiny blurred still (data URL), shown under it while it loads. */
	blur?: string;
	/** Main colour of the still, shown under it while it loads. */
	color?: string;
	kind: MediaKind;
	/** Absolute URL of the glb; only with a still. */
	modelUrl?: string;
	/** Absolute URL of the picture (1x still, icon or cover). */
	src?: string;
	/** `srcset` of a still: 1x and 2x by width. */
	srcSet?: string;
	/** A cover is a wide scene: cropped, not fitted. */
	wide?: boolean;
}

/** Props of one record card, the same for the row and the grid card. */
export interface RecordCardProps {
	className?: string;
	/**
	 * One of the first cards of the list, seen without scrolling: its picture
	 * loads at once instead of when scrolled near.
	 */
	eager?: boolean;
	/** Legend sign of the record's kind, for a record without any art. */
	glyph?: Glyph;
	/**
	 * One of the very first cards: its picture also loads before everything
	 * else, since it is the largest thing on the page. Kept to a few, so they
	 * do not share a phone's connection with every other eager card.
	 */
	lead?: boolean;
	/** Called with the record when it is picked (click, tap, Enter, Space). */
	onSelect?: (record: RecordItem) => void;
	record: RecordItem;
	/** This is the selected record (aria-current, data-selected). */
	selected?: boolean;
	/** Put the kind above the name, for lists that mix kinds. */
	showKind?: boolean;
	/**
	 * The stat column every card of the list leads with (the one it is sorted
	 * by), shown when the record has it. Without it each card leads with its
	 * own first stat.
	 */
	statSource?: string;
}

/**
 * The pressable surface the row and the grid card share (the database card
 * look): card colours, lip shadow, lift on hover, ring on focus and select.
 * Each adds its own layout after it.
 */
export const RECORD_SURFACE =
	"group rounded-2xl bg-card p-2.5 text-left text-card-foreground shadow-[0_3px_0_var(--surface-lip)] outline-none transition-[translate,box-shadow] duration-100 hover:-translate-y-0.5 hover:shadow-[0_5px_0_var(--surface-lip)] focus-visible:ring-3 focus-visible:ring-ring/60 active:translate-y-0.5 active:shadow-[0_2px_0_var(--surface-lip)] data-selected:ring-3 data-selected:ring-ring/60 motion-reduce:transition-none";

/** A grid of record cards, as wide as it is given; `data-layout="grid"` goes with it. */
export const RECORD_GRID =
	"moco-record-list grid auto-rows-fr grid-cols-[repeat(auto-fill,minmax(var(--record-card-min),1fr))] gap-3 *:min-w-0";

/** Key of a record across kinds; the "selected" value of a list. */
export const recordId = (record: Pick<RecordItem, "kind" | "slug">): string =>
	`${record.kind}:${record.slug}`;

/** Absolute `src` (1x) and `srcset` (1x and 2x by width) of a model still. */
export function stillSources(still: StillArt): { src: string; srcSet: string } {
	const one = assetUrl(still.urls["1x"]);
	const two = assetUrl(still.urls["2x"]);
	return {
		src: one,
		srcSet: `${one} ${STILL_PIXELS["1x"]}w, ${two} ${STILL_PIXELS["2x"]}w`,
	};
}

export function recordPicture(record: RecordItem): RecordPicture {
	const { modelUrl, still } = record;
	if (still && modelUrl) {
		return {
			blur: still.blur,
			color: still.color,
			kind: "still",
			modelUrl: assetUrl(modelUrl),
			...stillSources(still),
		};
	}
	const icon = iconUrlOf(record);
	if (icon) {
		return { kind: "art", src: icon };
	}
	const cover = coverUrlOf(record);
	if (cover) {
		return { kind: "art", src: cover, wide: true };
	}
	const foe = record.foe?.still ?? record.cardArt?.still;
	if (foe) {
		return {
			blur: foe.blur,
			color: foe.color,
			kind: "still",
			...stillSources(foe),
		};
	}
	const linked = record.cardArt?.iconUrl ?? record.cardArt?.coverUrl;
	if (linked) {
		return {
			kind: "art",
			src: assetUrl(linked),
			wide: !record.cardArt?.iconUrl,
		};
	}
	return { kind: CARD_ART_KINDS.has(record.kind) ? "text" : "sign" };
}

/** The picture of a small list row (search, map lists), from `recordPicture`. */
export interface RowArt {
	/** A wide scene, cropped to the square. */
	coverUrl?: string;
	/** Square game icon, 96 px when the record has its own. */
	iconUrl?: string;
	still?: StillArt;
	/** No picture: the row shows its text only. */
	text: boolean;
}

export function rowArt(record: RecordItem): RowArt {
	const iconUrl = iconUrlOf(record, 96);
	const coverUrl = iconUrl ? undefined : coverUrlOf(record);
	const still = record.still ?? record.foe?.still ?? record.cardArt?.still;
	if (iconUrl || coverUrl || still) {
		return { coverUrl, iconUrl, still, text: false };
	}
	const picture = recordPicture(record);
	if (picture.kind === "art" && picture.src) {
		return picture.wide
			? { coverUrl: picture.src, text: false }
			: { iconUrl: picture.src, text: false };
	}
	return { text: picture.kind === "text" };
}

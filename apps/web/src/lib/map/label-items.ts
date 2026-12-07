import { type Measure, PIN_NAME } from "./label-measure";
import {
	type LabelItem,
	type LabelObstacle,
	type LabelSpot,
	placeLabelsSteps,
} from "./label-place";
import { badgeOf, bubblePx, pinPx } from "./mark-size";
import type { Mark } from "./marks";
import type { StagePlace } from "./model";
import { type PlateSpot, plateNumberSpots, plateSpots } from "./plate-spots";
import { runToEnd, type Steps } from "./slice";
import { type ZoneLabelInput, zoneLabelItem } from "./zone-labels";
import { levelRange } from "./zoom-level";

/**
 * Everything the one placement pass of a zoom level needs, and its result:
 * the story map's area plates (on each area's own ground, ./plate-spots.ts), the pin names and the zone names as items,
 * every pin, bubble and badge as an obstacle (./label-place.ts). Pure.
 */

/** Share of a pin's half size that a name may not cover: the game's icons have soft, see-through edges. */
export const PIN_SOLID_SHARE = 0.8;
/** Space between a pin and its own name, in screen pixels (map-labels.css). */
export const NAME_GAP_PX = 2;
/** Area plates of a story map go before every marker type's name. */
export const PLATE_RANK = -100;
/**
 * Pins from this rank on (Chaos Fog entries, events, monsters, landmarks:
 * ./marker-types.ts), but no way around (travel), are cover tier 2: a story
 * map's area number may cover them when its area has no other spot at that
 * zoom (the cover pass of ./label-place.ts). Counts (spawn bubbles, "+N"
 * badges) are tier 1: an area plate goes over them. Bosses, quests and ways
 * around are tier 3, which no plate covers; the picked pin no name covers.
 */
export const COVER_RANK = 30;
/** What an area plate may cover in its own spots: counts and minor pins (spawns, Chaos Fog entries). */
export const PLATE_OVER = 1;
/** What an area number may cover when nothing else is left: counts and minor pins, never bosses, quests or ways around. */
export const PLATE_COVER_UP_TO = 3;
/** Pins no area plate covers, whatever their rank. */
const KEEP_CLEAR = new Set<string>(["boss", "campaignBoss", "quest", "travel"]);
/** Names of the picked out group go right after the picked thing's. */
const FOCUS_BOOST = -1000;

export interface LabelInput {
	/** Markers of the picked out group. */
	focus?: ReadonlySet<string>;
	/** Name of each marker, by id. */
	labelOf: (id: string) => string;
	level: number;
	marks: readonly Mark[];
	measure: Measure;
	/** The panel's "Pin names" switch: every pin's name, or only the picked one's. */
	names: boolean;
	places?: readonly StagePlace[];
	/** Zones drawn at this level, with their name's width measured. */
	zones: readonly ZoneLabelInput[];
}

/** Where the names go: the spot of each name shown, by the thing's own id. */
export interface PlacedLabels {
	/** By marker id of the pin's lead, with the name's width. */
	pins: Map<string, LabelSpot & PinText>;
	/** By place param, with the plate's form ("full" or "code"). */
	places: Map<string, PlateSpot>;
	/** By zone marker id. */
	zones: Map<string, LabelSpot>;
}

/** How readily a story map's area plate may cover a pin: LabelObstacle.soft. */
const pinTier = (mark: Mark): 2 | 3 | undefined => {
	if (mark.picked) {
		return;
	}
	return mark.rank >= COVER_RANK && !KEEP_CLEAR.has(mark.leadCat) ? 2 : 3;
};

/** Pins, bubbles and badges as boxes no name may cover. */
export function markObstacles(
	marks: readonly Mark[],
	level: number
): LabelObstacle[] {
	const badge = badgeOf(level);
	const list: LabelObstacle[] = [];
	for (const mark of marks) {
		const soft = pinTier(mark);
		const count = mark.picked ? undefined : 1;
		if (mark.kind === "bubble") {
			const half = bubblePx(mark.ids.length, level) / 2;
			list.push({
				dx: 0,
				dy: 0,
				hh: half,
				hw: half,
				owner: mark.id,
				soft: count,
				x: mark.x,
				y: mark.y,
			});
			continue;
		}
		const half =
			(pinPx(mark.leadCat, level, mark.picked) / 2) * PIN_SOLID_SHARE;
		list.push({
			dx: 0,
			dy: 0,
			hh: half,
			hw: half,
			owner: mark.id,
			soft,
			x: mark.x,
			y: mark.y,
		});
		if (mark.kind !== "pin") {
			list.push({
				dx: badge.offset,
				dy: -badge.offset,
				hh: badge.size / 2,
				hw: badge.size / 2,
				owner: `${mark.id}#badge`,
				soft: count,
				x: mark.x,
				y: mark.y,
			});
		}
	}
	return list;
}

/** The spots of a pin's name: under it, over it, right, left. */
export function pinNameSpots(
	mark: Mark,
	width: number,
	level: number
): LabelSpot[] {
	const r = pinPx(mark.leadCat, level, mark.picked) / 2;
	const hh = PIN_NAME.height / 2;
	const hw = width / 2;
	const base = { hh, hw, x: mark.x, y: mark.y };
	const down = r - NAME_GAP_PX + hh;
	return [
		{ ...base, dx: 0, dy: down, side: "below" },
		{ ...base, dx: 0, dy: -down, side: "above" },
		{ ...base, dx: r + NAME_GAP_PX + hw, dy: 0, side: "right" },
		{ ...base, dx: -(r + NAME_GAP_PX + hw), dy: 0, side: "left" },
	];
}

interface PinText {
	text: string;
	width: number;
}

/** The pin names to place: every pin's with names on, else the picked one's. */
function pinItems(input: LabelInput, texts: Map<string, PinText>): LabelItem[] {
	const { focus, labelOf, level, marks, measure, names } = input;
	const items: LabelItem[] = [];
	for (const mark of marks) {
		if (mark.kind === "bubble" || !(names || mark.picked)) {
			continue;
		}
		const text = labelOf(mark.lead);
		const width = measure(text, PIN_NAME);
		texts.set(mark.lead, { text, width });
		items.push({
			id: `pin:${mark.lead}`,
			must: mark.picked,
			owner: mark.id,
			rank: mark.rank + (focus?.has(mark.lead) ? FOCUS_BOOST : 0),
			spots: pinNameSpots(mark, width, level),
			weight: mark.ids.length,
		});
	}
	return items;
}

/** Sorts the placed spots back to pins, zones and plates by their item id. */
function sortPlaced(
	spots: ReadonlyMap<string, LabelSpot>,
	texts: ReadonlyMap<string, PinText>
): PlacedLabels {
	const placed: PlacedLabels = {
		pins: new Map(),
		places: new Map(),
		zones: new Map(),
	};
	for (const [id, spot] of spots) {
		const cut = id.indexOf(":");
		const kind = id.slice(0, cut);
		const own = id.slice(cut + 1);
		const text = texts.get(own);
		if (kind === "pin" && text) {
			placed.pins.set(own, { ...spot, ...text });
		} else if (kind === "zone") {
			placed.zones.set(own, spot);
		} else if (kind === "place") {
			placed.places.set(own, spot as PlateSpot);
		}
	}
	return placed;
}

/**
 * Places every name of the map for one zoom level, pausing between small
 * steps (./slice.ts) so the map can spread it over frames.
 */
export function* placeMapLabelsSteps(input: LabelInput): Steps<PlacedLabels> {
	const { level, marks, measure } = input;
	const texts = new Map<string, PinText>();
	const items = pinItems(input, texts);
	yield;
	const range = levelRange(level);
	for (const zone of input.zones) {
		const item = zoneLabelItem(zone, range.lo);
		if (item) {
			items.push(item);
		}
	}
	for (const place of input.places ?? []) {
		items.push({
			// The number alone over minor pins when nothing else is free.
			cover: () => plateNumberSpots(place, measure, range.lo, true),
			coverUpTo: PLATE_COVER_UP_TO,
			id: `place:${place.param}`,
			over: PLATE_OVER,
			rank: PLATE_RANK,
			spots: () => plateSpots(place, measure, range.lo, input.places),
			// Smaller areas first: they have the fewest spots.
			weight: -place.w * place.h,
		});
	}
	const spots = yield* placeLabelsSteps(
		items,
		markObstacles(marks, level),
		range
	);
	return sortPlaced(spots, texts);
}

/** Places every name of the map for one zoom level in one go. */
export const placeMapLabels = (input: LabelInput): PlacedLabels =>
	runToEnd(placeMapLabelsSteps(input));

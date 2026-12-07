import { type Measure, PIN_NAME, PLATE_NAME } from "./label-measure";
import {
	type LabelItem,
	type LabelObstacle,
	type LabelSpot,
	placeLabelsSteps,
} from "./label-place";
import { badgeOf, bubblePx, pinPx } from "./mark-size";
import type { Mark } from "./marks";
import type { StagePlace } from "./model";
import { runToEnd, type Steps } from "./slice";
import { type ZoneLabelInput, zoneLabelItem } from "./zone-labels";
import { levelRange } from "./zoom-level";

/**
 * Everything the one placement pass of a zoom level needs, and its result:
 * the story map's area plates, the pin names and the zone names as items,
 * every pin, bubble and badge as an obstacle (./label-place.ts). Pure.
 */

/** Share of a pin's half size that a name may not cover: the game's icons have soft, see-through edges. */
export const PIN_SOLID_SHARE = 0.8;
/** Space between a pin and its own name, in screen pixels (map-labels.css). */
export const NAME_GAP_PX = 2;
/** Area plates of a story map go before every marker type's name. */
export const PLATE_RANK = -100;
/** Names of the picked out group go right after the picked thing's. */
const FOCUS_BOOST = -1000;

/** A plate is a pill: 4 px padding round a 24 px number disc, then the name. */
const PLATE_PAD_PX = 4;
const PLATE_CODE_PX = 24;
const PLATE_CODE_PAD_PX = 12;
const PLATE_GAP_PX = 6;
const PLATE_LIFT_PX = 6;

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

/** A plate's spot, with its form: number and name ("full"), or the number alone ("code"). */
export type PlateSpot = LabelSpot & { form: "code" | "full" };

/** Where the names go: the spot of each name shown, by the thing's own id. */
export interface PlacedLabels {
	/** By marker id of the pin's lead, with the name's width. */
	pins: Map<string, LabelSpot & PinText>;
	/** By place param, with the plate's form ("full" or "code"). */
	places: Map<string, PlateSpot>;
	/** By zone marker id. */
	zones: Map<string, LabelSpot>;
}

/** Pins, bubbles and badges as boxes no name may cover. */
export function markObstacles(
	marks: readonly Mark[],
	level: number
): LabelObstacle[] {
	const badge = badgeOf(level);
	const list: LabelObstacle[] = [];
	for (const mark of marks) {
		if (mark.kind === "bubble") {
			const half = bubblePx(mark.ids.length, level) / 2;
			list.push({
				dx: 0,
				dy: 0,
				hh: half,
				hw: half,
				owner: mark.id,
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

/** Widths of a plate in its two forms: number and name, or number alone. */
export function plateWidths(
	place: StagePlace,
	measure: Measure
): { code: number; full: number } {
	const codeStyle = { ...PLATE_NAME, pad: PLATE_CODE_PAD_PX };
	const disc = Math.max(PLATE_CODE_PX, measure(String(place.code), codeStyle));
	const code = disc + PLATE_PAD_PX * 2;
	return { code, full: code + PLATE_GAP_PX + measure(place.name, PLATE_NAME) };
}

/** Spots across an area tried for a plate's number, per side of the grid. */
const PLATE_GRID = 7;

/**
 * The spots of a plate: over the area's top edge, else just inside it, else
 * in its middle; whole, else the number alone; else the number anywhere
 * inside the area, nearest its middle first (a story map's busy areas have
 * pins on all three, and the number is how a reader finds the area).
 */
function* plateSpots(place: StagePlace, measure: Measure): Iterable<PlateSpot> {
	const widths = plateWidths(place, measure);
	const hh = PLATE_CODE_PX / 2 + PLATE_PAD_PX;
	const lift = hh + PLATE_LIFT_PX;
	const top = { x: place.x + place.w / 2, y: place.y };
	const middle = { x: place.x + place.w / 2, y: place.y + place.h / 2 };
	for (const form of ["full", "code"] as const) {
		const hw = widths[form] / 2;
		yield { ...top, dx: 0, dy: -lift, form, hh, hw, side: "above" };
		yield { ...top, dx: 0, dy: lift, form, hh, hw, side: "below" };
		yield { ...middle, dx: 0, dy: 0, form, hh, hw, side: "middle" };
	}
	const inside: { d: number; x: number; y: number }[] = [];
	for (let i = 0; i < PLATE_GRID; i += 1) {
		for (let j = 0; j < PLATE_GRID; j += 1) {
			const x = place.x + (place.w * (i + 0.5)) / PLATE_GRID;
			const y = place.y + (place.h * (j + 0.5)) / PLATE_GRID;
			inside.push({ d: (x - middle.x) ** 2 + (y - middle.y) ** 2, x, y });
		}
	}
	inside.sort((a, b) => a.d - b.d);
	const hw = widths.code / 2;
	for (const { x, y } of inside) {
		yield { dx: 0, dy: 0, form: "code", hh, hw, side: "inside", x, y };
	}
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
			id: `place:${place.param}`,
			rank: PLATE_RANK,
			spots: () => plateSpots(place, measure),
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

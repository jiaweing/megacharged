import type { CampaignAreaPlacement } from "@mocodb/game-data/entity";
import type { Point, Ring } from "@mocodb/game-data/geometry/ring";

import { factSheets } from "./fact-sheets";
import { groupIdFor } from "./marker-sort";
import type {
	Stage,
	StageGroup,
	StageMarker,
	StagePlace,
	StageZone,
	StoryRoute,
} from "./model";
import { placeZone } from "./stage-zones";

/** Address value prefix of a story map. */
export const CAMPAIGN_PARAM = "campaign:";
/** Room around the outermost areas of a story map, in tiles. */
const STORY_PAD = 18;

/** One area of a story map: its own map, and where the campaign layout puts it. */
export interface StoryPart {
	/** What the campaign says of the area beyond its box: ground, name spot, story. */
	area?: Pick<CampaignAreaPlacement, "ground" | "nameSpot" | "story">;
	code: number;
	/** Box of the area on the campaign layout, in tiles. */
	place: { height: number; width: number; x: number; y: number };
	stage: Stage;
}

/** A teleport link between two parts, with its gates in tiles of each part's own map. */
export interface StoryLink {
	from: number;
	gates?: [Point, Point];
	to: number;
}

/** Moves and scales a point of an area map onto the story map. */
interface Shift {
	ox: number;
	oy: number;
	sx: number;
	sy: number;
}

const shiftPoint = ({ ox, oy, sx, sy }: Shift, p: Point): Point => ({
	x: ox + p.x * sx,
	y: oy + p.y * sy,
});

const shiftRing = ({ ox, oy, sx, sy }: Shift, ring: Ring): Ring =>
	ring.map((value, i) => (i % 2 === 0 ? ox + value * sx : oy + value * sy));

/** The place of one part on the story map: its box, ground outline, name spot and story. */
function placeOf(part: StoryPart, shift: Shift): StagePlace {
	const { area, code, place, stage } = part;
	const ground = area?.ground;
	return {
		code,
		ground: stage.ground,
		h: place.height,
		label: ground ? shiftPoint(shift, ground.label) : undefined,
		name: stage.name,
		nameSpot: area?.nameSpot ? shiftPoint(shift, area.nameSpot) : undefined,
		order: area?.story?.order,
		outline: ground?.rings.map((ring) => shiftRing(shift, ring)),
		param: stage.param,
		role: area?.story?.role,
		w: place.width,
		x: shift.ox,
		y: shift.oy,
	};
}

/**
 * The areas of a story map in the order a player travels them, for the route
 * list of the legend. Empty unless every area has its story step from the
 * import: the game's own area codes count the main maps first and their part
 * maps after, which is not a route, so data without the steps shows no route
 * list instead of a wrong one.
 */
export function routePlaces(places: readonly StagePlace[]): StagePlace[] {
	if (places.some((place) => place.order === undefined)) {
		return [];
	}
	return [...places].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
}

/**
 * The paths of a story map: each link from gate to gate, or, when a map has
 * no gate, between the two areas' label points; a link with neither is left
 * out (nothing to draw it from that is on the ground).
 */
function storyRoutes(
	links: readonly StoryLink[],
	parts: readonly StoryPart[],
	shifts: readonly Shift[]
): StoryRoute[] {
	const routes: StoryRoute[] = [];
	for (const { from, gates, to } of links) {
		const a = shifts[from];
		const b = shifts[to];
		if (!(a && b)) {
			continue;
		}
		const pa = gates?.[0] ?? parts[from]?.area?.ground?.label;
		const pb = gates?.[1] ?? parts[to]?.area?.ground?.label;
		if (pa && pb) {
			routes.push({ from, points: [shiftPoint(a, pa), shiftPoint(b, pb)], to });
		}
	}
	return routes;
}

/**
 * Lays the maps of a campaign's areas out on one map: each marker moves by
 * its area's place on the campaign layout, so every spawn of the story shows
 * at once. An area drawn at another size than its own grid is scaled to fit.
 * Groups of the same thing add up across areas.
 */
export function mergeStory(
	campaign: { name: string; slug: string },
	parts: StoryPart[],
	links: StoryLink[]
): Stage | null {
	const [lead] = parts;
	if (!lead) {
		return null;
	}
	const minX = Math.min(...parts.map((p) => p.place.x)) - STORY_PAD;
	const minY = Math.min(...parts.map((p) => p.place.y)) - STORY_PAD;
	const maxX =
		Math.max(...parts.map((p) => p.place.x + p.place.width)) + STORY_PAD;
	const maxY =
		Math.max(...parts.map((p) => p.place.y + p.place.height)) + STORY_PAD;

	const markers: StageMarker[] = [];
	const zones: StageZone[] = [];
	const groups = new Map<string, StageGroup>();
	const unplaced = new Map<string, StageGroup>();
	/** Adds an area's group to the story's; returns the id it has on the story map. */
	const add = (into: Map<string, StageGroup>, group: StageGroup): string => {
		const id = groupIdFor(group.id, group.type, (other) => into.get(other));
		const known = into.get(id);
		if (known) {
			known.count += group.count;
		} else {
			into.set(id, { ...group, id });
		}
		return id;
	};
	const { sheetOf, sheets } = factSheets();
	const shifts: Shift[] = parts.map(({ place, stage }) => ({
		ox: place.x - minX,
		oy: place.y - minY,
		sx: place.width / stage.width,
		sy: place.height / stage.height,
	}));

	parts.forEach(({ code, stage }, p) => {
		const { ox, oy, sx, sy } = shifts[p] as Shift;
		const storyId = new Map(
			stage.groups.map((group) => [group.id, add(groups, group)])
		);
		for (const marker of stage.markers) {
			const b = marker.bounds;
			const shape = marker.z === undefined ? undefined : stage.zones[marker.z];
			markers.push({
				...marker,
				bounds: b
					? [ox + b[0] * sx, oy + b[1] * sy, ox + b[2] * sx, oy + b[3] * sy]
					: undefined,
				f: sheetOf(stage.facts[marker.f] ?? []),
				g: storyId.get(marker.g) ?? marker.g,
				id: `${code}-${marker.id}`,
				p,
				x: ox + marker.x * sx,
				y: oy + marker.y * sy,
				z: shape ? zones.push(placeZone(shape, ox, oy, sx, sy)) - 1 : undefined,
			});
		}
		for (const group of stage.unplaced) {
			add(unplaced, group);
		}
	});

	const byCountThenName = (a: StageGroup, b: StageGroup): number =>
		b.count - a.count || a.name.localeCompare(b.name);
	return {
		campaign: campaign.name,
		coverUrl: parts.find((part) => part.stage.coverUrl)?.stage.coverUrl,
		entry: { kind: "campaign", slug: campaign.slug },
		facts: sheets,
		glyphs: lead.stage.glyphs,
		ground: {},
		groups: [...groups.values()].sort(byCountThenName),
		height: maxY - minY,
		legend: lead.stage.legend,
		markers,
		name: campaign.name,
		param: `${CAMPAIGN_PARAM}${campaign.slug}`,
		places: parts.map((part, p) => placeOf(part, shifts[p] as Shift)),
		routes: storyRoutes(links, parts, shifts),
		unplaced: [...unplaced.values()]
			.filter((group) => !groups.has(group.id))
			.sort(byCountThenName),
		variant: "Story map",
		width: maxX - minX,
		world: lead.stage.world,
		zones,
	};
}

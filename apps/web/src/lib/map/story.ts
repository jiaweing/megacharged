import { groupIdFor } from "./marker-sort";
import type { Fact, Stage, StageGroup, StageMarker, StageZone } from "./model";
import { placeZone } from "./stage-zones";

/** Address value prefix of a story map. */
export const CAMPAIGN_PARAM = "campaign:";
/** Room around the outermost areas of a story map, in tiles. */
const STORY_PAD = 18;

/** One area of a story map: its own map, and where the campaign layout puts it. */
export interface StoryPart {
	code: number;
	/** Box of the area on the campaign layout, in tiles. */
	place: { height: number; width: number; x: number; y: number };
	stage: Stage;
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
	links: [number, number][]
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
	const sheets: Fact[][] = [];
	const sheetIndex = new Map<string, number>();
	const sheetOf = (facts: Fact[]): number => {
		const id = JSON.stringify(facts);
		let index = sheetIndex.get(id);
		if (index === undefined) {
			index = sheets.push(facts) - 1;
			sheetIndex.set(id, index);
		}
		return index;
	};

	parts.forEach(({ code, place, stage }, p) => {
		const ox = place.x - minX;
		const oy = place.y - minY;
		const sx = place.width / stage.width;
		const sy = place.height / stage.height;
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
		places: parts.map(({ code, place, stage }) => ({
			code,
			ground: stage.ground,
			h: place.height,
			name: stage.name,
			param: stage.param,
			w: place.width,
			x: place.x - minX,
			y: place.y - minY,
		})),
		routes: links,
		unplaced: [...unplaced.values()]
			.filter((group) => !groups.has(group.id))
			.sort(byCountThenName),
		variant: "Story map",
		width: maxX - minX,
		world: lead.stage.world,
		zones,
	};
}

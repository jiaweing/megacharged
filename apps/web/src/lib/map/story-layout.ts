import type {
	CampaignAreaPlacement,
	CampaignData,
	CampaignLink,
} from "@mocodb/game-data/entity";
import type { Point } from "@mocodb/game-data/geometry/ring";

import layout1440 from "./story-layout-14.4.0.json";

/**
 * The layout of a campaign's story map as the import works it out from the
 * game files of one version: each area's walkable ground, the spot where the
 * game writes its name, its step in the story, and the gate pair of each
 * teleport link (tools/extract, campaign import).
 *
 * A campaign record that was imported before the import carried these has
 * only the areas' boxes, and a story map of boxes has no outlines, no name
 * plates and no route. This fills what such a record lacks from the same
 * values kept here per game version, so the areas are drawn and named now.
 * What the API sends always wins, and nothing is filled for another game
 * version or for an area whose box differs from the one the layout was made
 * for: an outline of an older map would name the wrong ground.
 */

/** One area of a kept layout: its box, to tell it is the same map, and what the import derived. */
type LayoutArea = Pick<
	CampaignAreaPlacement,
	| "code"
	| "ground"
	| "height"
	| "nameSpot"
	| "story"
	| "width"
	| "worldX"
	| "worldY"
>;

interface LayoutLink {
	/** Area keys. */
	from: string;
	gates?: [Point, Point];
	to: string;
}

export interface CampaignLayout {
	/** By area key. */
	areas: Record<string, LayoutArea>;
	links: LayoutLink[];
}

/** Kept layouts by game version, then by campaign slug. */
const LAYOUTS: Record<string, Record<string, CampaignLayout>> = {
	"14.4.0": layout1440 as unknown as Record<string, CampaignLayout>,
};

/** The kept layout of a campaign at a game version, when there is one. */
export const storyLayout = (
	gameVersion: string,
	slug: string
): CampaignLayout | undefined => LAYOUTS[gameVersion]?.[slug];

const BOX = ["code", "height", "width", "worldX", "worldY"] as const;

const sameBox = (placement: CampaignAreaPlacement, known: LayoutArea) =>
	BOX.every((field) => placement[field] === known[field]);

/**
 * A campaign's data with the gaps of its layout filled from the kept layout
 * of its game version. Returns the data as it is when nothing is kept for
 * it. The story steps are filled for every area or for none, so two sources
 * never number one route.
 */
export function fillStoryLayout(
	data: CampaignData,
	layout: CampaignLayout | undefined
): CampaignData {
	if (!layout) {
		return data;
	}
	const known = new Map<string, LayoutArea>();
	for (const placement of data.areas) {
		const area = layout.areas[placement.area.key];
		if (area && sameBox(placement, area)) {
			known.set(placement.area.key, area);
		}
	}
	if (known.size === 0) {
		return data;
	}
	const fillStory =
		known.size === data.areas.length &&
		data.areas.every((placement) => placement.story === undefined);
	const areas = data.areas.map((placement): CampaignAreaPlacement => {
		const area = known.get(placement.area.key);
		if (!area) {
			return placement;
		}
		return {
			...placement,
			ground: placement.ground ?? area.ground,
			nameSpot: placement.nameSpot ?? area.nameSpot,
			story: fillStory ? area.story : placement.story,
		};
	});
	const links = data.links.map((link): CampaignLink => {
		if (link.gates || !(known.has(link.from.key) && known.has(link.to.key))) {
			return link;
		}
		const kept = layout.links.find(
			({ from, to }) => from === link.from.key && to === link.to.key
		);
		return kept?.gates ? { ...link, gates: kept.gates } : link;
	});
	return { ...data, areas, links };
}

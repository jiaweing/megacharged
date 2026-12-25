import type {
	Atlas,
	AtlasArea,
	AtlasCampaign,
	AtlasWorld,
} from "@/lib/map/model";

import { byName, type ListSpec } from "./list-view";

/** One map of the picker: a story map, or an area with its world. */
export type MapEntry = {
	name: string;
	/** What picking it opens: an area slug, or "campaign:" and a campaign slug. */
	param: string;
} & (
	| { area?: undefined; campaign: AtlasCampaign; type: "story" }
	| {
			area: AtlasArea;
			campaign?: undefined;
			type: "area" | "copy";
			world: AtlasWorld;
	  }
);

const TYPES: Record<MapEntry["type"], string> = {
	area: "Regular areas",
	copy: "Story and tutorial copies",
	story: "Story map",
};
const TYPE_ORDER = ["story", "area", "copy"];

/** The sort that puts every map in one A to Z list. */
export const AZ_SORT = "name";

/** Every map in the picker's own order: story maps, then world by world, a world's copies last. */
export function mapEntries({
	campaigns,
	worlds,
}: Pick<Atlas, "campaigns" | "worlds">): MapEntry[] {
	const stories = campaigns.map(
		(campaign): MapEntry => ({
			campaign,
			name: campaign.name,
			param: `campaign:${campaign.slug}`,
			type: "story",
		})
	);
	const areas = worlds.flatMap((world) => {
		const entry = (area: AtlasArea): MapEntry => ({
			area,
			name: area.name,
			param: area.slug,
			type: area.variant ? "copy" : "area",
			world,
		});
		return [
			...world.areas.filter((area) => !area.variant),
			...world.areas.filter((area) => area.variant),
		].map(entry);
	});
	return [...stories, ...areas];
}

/** How the map picker is searched, filtered and sorted. */
export const MAP_SPEC: ListSpec<MapEntry> = {
	fields: [
		{
			id: "world",
			label: "World",
			valuesOf: (entry) => (entry.area ? [entry.world.name] : []),
		},
		{
			id: "type",
			label: "Type",
			nameOf: (type) => TYPES[type as MapEntry["type"]] ?? type,
			rank: (type) => TYPE_ORDER.indexOf(type),
			valuesOf: (entry) => [entry.type],
		},
	],
	sorts: [
		{ id: "world", label: "By world" },
		{
			// The story map is its own kind of card: it stays on top.
			compare: (a, b) =>
				Number(b.type === "story") - Number(a.type === "story") ||
				byName(a.name, b.name),
			id: AZ_SORT,
			label: "A to Z",
		},
	],
	textOf: (entry) =>
		entry.area
			? [entry.name, entry.area.variant, entry.world.name]
					.filter(Boolean)
					.join(" ")
			: `${entry.name} ${TYPES.story}`,
};

import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	AreaData,
	CampaignData,
	EntityRef,
	ResolvedRef,
} from "@mocodb/game-data/entity";

import { artOf, artUrl, assetUrl, coverUrlOf, iconUrlOf } from "@/lib/asset";
import { apiAsset, getEntities, getEntity, getVersions } from "@/lib/game-api";
import { kept } from "@/lib/kept";

import { getGlyphs } from "./glyphs";
import { LANDMARK_NAMES, refId } from "./marker-sort";
import type {
	Atlas,
	AtlasArea,
	AtlasCampaign,
	AtlasWorld,
	Stage,
} from "./model";
import { buildStage } from "./stage-build";
import { zoneNames } from "./stage-zones";
import {
	CAMPAIGN_PARAM,
	mergeStory,
	type StoryLink,
	type StoryPart,
} from "./story";
import { flipBoxes, flipStage } from "./story-shift";

/**
 * Server side of the map app: turns the game API's records into the atlas (what
 * maps exist) and one stage (an area with its markers). Server components only.
 */

const CAMPAIGN_KEY = /^c\d+_m\d+/;
const WORLD_NUMBER = /^w0?(\d+)_/;
/** Keys of the plain open areas, such as W01_OA01. */
const NUMBERED_AREA = /^w\d+_oa\d+$/i;
const LAST_WORLD = 99;

/** Why two areas share a name: the game ships story and tutorial copies. */
function variantOf(key: string): string | undefined {
	const k = key.toLowerCase();
	if (CAMPAIGN_KEY.test(k) || k.endsWith("_campaign")) {
		return "Campaign";
	}
	if (k.startsWith("tutorial")) {
		return "Tutorial";
	}
	if (k.endsWith("_objective")) {
		return "Objective";
	}
	if (k.endsWith("_proto")) {
		return "Early version";
	}
}

const toArea = (ref: ResolvedRef): AtlasArea => ({
	key: ref.key,
	name: ref.name,
	slug: ref.slug,
	thumbUrl: apiAsset(`/api/maps/area/${ref.slug}.png`),
	// The API tells same-named areas apart from the game's own flags.
	variant: ref.variant ?? variantOf(ref.key),
});

/** Plain areas first, then the copies, each by name. */
const byVariantThenName = (a: AtlasArea, b: AtlasArea): number =>
	Number(Boolean(a.variant)) - Number(Boolean(b.variant)) ||
	a.name.localeCompare(b.name) ||
	a.key.localeCompare(b.key);

/** Worlds in the order the game numbers their areas; the home world goes last. */
function worldOrder(world: AtlasWorld): number {
	const counts = new Map<number, number>();
	for (const area of world.areas) {
		const n = Number(WORLD_NUMBER.exec(area.key.toLowerCase())?.[1]);
		if (Number.isFinite(n)) {
			counts.set(n, (counts.get(n) ?? 0) + 1);
		}
	}
	const [top] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
	if (!top || top[0] === 0) {
		return LAST_WORLD;
	}
	return top[0];
}

function toWorld(world: EntityDetail): AtlasWorld {
	const refs = (world.data as { areas?: EntityRef[] }).areas ?? [];
	const areas: AtlasArea[] = [];
	for (const ref of refs) {
		const resolved = world.linked[refId(ref)];
		if (resolved?.kind === "area") {
			areas.push(toArea(resolved));
		}
	}
	areas.sort(byVariantThenName);
	return {
		areas,
		iconUrl: artUrl(artOf(world).icon, "96") ?? iconUrlOf(world, 96),
		name: world.name,
		slug: world.slug,
	};
}

/** A campaign's data: the import sends each area's ground, name spot and story step, and each link's gates. */
const campaignData = (campaign: EntityDetail): CampaignData =>
	campaign.data as CampaignData;

function toCampaign(campaign: EntityDetail): AtlasCampaign {
	const data = campaignData(campaign);
	const stops: AtlasCampaign["stops"] = [];
	for (const placed of data.areas) {
		const resolved = campaign.linked[refId(placed.area)];
		if (resolved) {
			stops.push({
				area: toArea(resolved),
				artUrl: `/ground/384/area/${resolved.slug}.webp`,
				code: placed.code,
				height: placed.height,
				order: placed.story?.order,
				width: placed.width,
				x: placed.worldX,
				y: placed.worldY,
			});
		}
	}
	const links: [string, string][] = [];
	for (const { from, to } of data.links) {
		const a = campaign.linked[refId(from)];
		const b = campaign.linked[refId(to)];
		if (a && b) {
			links.push([a.slug, b.slug]);
		}
	}
	return {
		links,
		name: campaign.name,
		slug: campaign.slug,
		// Flipped with its story map (./story-shift.ts), so its drawing faces the same way.
		stops: flipBoxes(stops),
	};
}

/** How long built maps are reused: made anew after five minutes, like the API's own cache, and never shown past an hour. */
const KEPT = { staleMs: 3_600_000, ttlMs: 300_000 };

const keptAtlas = kept(readAtlas, {
	...KEPT,
	isGood: (atlas) => atlas !== undefined,
	max: 1,
});

/** Every world and campaign with its areas. */
export const getAtlas = (): Promise<Atlas | undefined> => keptAtlas("");

async function readAtlas(): Promise<Atlas | undefined> {
	const [worlds, campaigns, versions, areas] = await Promise.all([
		getEntities("world"),
		getEntities("campaign"),
		getVersions(),
		getEntities("area"),
	]);
	const covers = new Map<string, string>();
	for (const area of areas ?? []) {
		const cover = coverUrlOf(area);
		if (cover) {
			covers.set(area.slug, cover);
		}
	}
	const withCover = (area: AtlasArea): AtlasArea => ({
		...area,
		coverUrl: covers.get(area.slug),
	});
	if (!(worlds && campaigns)) {
		return;
	}
	const [worldDetails, campaignDetails] = await Promise.all([
		Promise.all(worlds.map((w) => getEntity("world", w.slug))),
		Promise.all(campaigns.map((c) => getEntity("campaign", c.slug))),
	]);
	const atlasWorlds: AtlasWorld[] = [];
	for (const detail of worldDetails) {
		if (!detail) {
			continue;
		}
		const world = toWorld(detail);
		if (world.areas.length > 0) {
			atlasWorlds.push({ ...world, areas: world.areas.map(withCover) });
		}
	}
	atlasWorlds.sort((a, b) => worldOrder(a) - worldOrder(b));
	const atlasCampaigns: AtlasCampaign[] = [];
	for (const detail of campaignDetails) {
		if (detail) {
			const campaign = toCampaign(detail);
			atlasCampaigns.push({
				...campaign,
				stops: campaign.stops.map((stop) => ({
					...stop,
					area: withCover(stop.area),
				})),
			});
		}
	}
	// The first campaign's story map opens by default: every area of the first
	// world on one map. Without one, the first numbered area of the first world.
	const [firstPlain] = (atlasWorlds[0]?.areas ?? [])
		.filter((area) => !area.variant && NUMBERED_AREA.test(area.key))
		.sort((a, b) =>
			a.key.localeCompare(b.key, "en", { numeric: true, sensitivity: "base" })
		);
	const fallbackArea = firstPlain?.slug ?? atlasWorlds[0]?.areas[0]?.slug;
	const story = atlasCampaigns.find((campaign) => campaign.stops.length > 0);
	return {
		campaigns: atlasCampaigns,
		defaultArea: story ? `${CAMPAIGN_PARAM}${story.slug}` : fallbackArea,
		fallbackArea,
		gameVersion: versions?.latest,
		worlds: atlasWorlds,
	};
}

/** The address value of a map: the slug of an area, or "rift:" or "dojo:" and the slug of that record. */
const paramOf = (entity: EntityDetail): string =>
	entity.kind === "area" ? entity.slug : `${entity.kind}:${entity.slug}`;

/** Kinds whose maps are addressed with their kind as a prefix. */
const PREFIXED_PLACES = ["rift", "dojo"] as const;

/** Built maps kept at most: a story map alone is made of a dozen records and 2,500 markers. */
const STAGES_KEPT = 48;

/** One area, rift, dojo or story map ready for the map, or null when no released place has that address value. */
export const getStage = kept(readStage, {
	...KEPT,
	isGood: (stage) => Boolean(stage),
	max: STAGES_KEPT,
});

async function readStage(param: string): Promise<Stage | null | undefined> {
	if (param.startsWith(CAMPAIGN_PARAM)) {
		return storyStage(param.slice(CAMPAIGN_PARAM.length));
	}
	const kind = PREFIXED_PLACES.find((prefix) => param.startsWith(`${prefix}:`));
	const entity = kind
		? await getEntity(kind, param.slice(kind.length + 1))
		: await getEntity("area", param);
	return entity ? stageOf(entity) : entity;
}

/**
 * The map of an area, rift or dojo record, flipped to face the way the game
 * shows it (./story-shift.ts), or null when the record has no map.
 */
export async function stageOf(entity: EntityDetail): Promise<Stage | null> {
	const stage = await importStageOf(entity);
	return stage ? flipStage(stage) : null;
}

/** The map of a record as the import's frame has it, before the flip: what a story map lays out. */
async function importStageOf(entity: EntityDetail): Promise<Stage | null> {
	const glyphs = await getGlyphs();
	const data = entity.data as AreaData;
	const { map } = data;
	if (!map) {
		return null;
	}
	const links: Record<string, ResolvedRef> = { ...entity.linked };
	for (const ref of entity.refs) {
		links[refId(ref)] = ref;
	}

	const built = buildStage(map, links, glyphs.byName, (ref) =>
		iconUrlOf(ref, 96)
	);
	const campaign = data.campaign ? links[refId(data.campaign)] : undefined;
	const art = artOf(entity);
	return {
		campaign: campaign?.name,
		coverUrl: artUrl(art.cover, "640"),
		entry: { kind: entity.kind, slug: entity.slug },
		facts: built.facts,
		glyphs: glyphs.byCategory,
		ground: {
			art: art.map ? { path: art.map.url, width: art.map.width } : undefined,
			artUrl: art.map ? assetUrl(art.map.url) : undefined,
			maskUrl: entity.mapImageUrl ? apiAsset(entity.mapImageUrl) : undefined,
		},
		groups: built.groups,
		height: map.height,
		legend: {
			boss: map.legend.boss,
			campaignBoss: map.legend.campaignBoss,
			chaosFog: map.legend.chaosFog,
			event: map.legend.event,
			friendly: map.legend.friendly,
			monster: map.legend.monster,
			...LANDMARK_NAMES,
			...zoneNames(map.legend.chaosFog),
		},
		markers: built.markers,
		name: entity.name,
		param: paramOf(entity),
		shared: built.shared,
		unplaced: built.unplaced,
		variant: entity.variant ?? variantOf(entity.key),
		width: map.width,
		world: data.worldType,
		zones: built.zones,
	};
}

/** Every area of a campaign on one map, or null when no released campaign has that slug. */
async function storyStage(slug: string): Promise<Stage | null | undefined> {
	const campaign = await getEntity("campaign", slug);
	if (!campaign) {
		return campaign;
	}
	// A record imported before the import traced the areas has boxes only: the
	// kept layout of its game version fills the ground, name spots and story.
	const data = campaignData(campaign);
	const placed = data.areas.flatMap((placement) => {
		const ref = campaign.linked[refId(placement.area)];
		return ref?.kind === "area" ? [{ placement, ref }] : [];
	});
	const details = await Promise.all(
		placed.map(({ ref }) => getEntity("area", ref.slug))
	);
	// One area the API could not send would leave a hole in the story: show the offline state instead.
	if (details.some((detail) => detail === undefined)) {
		return;
	}
	const stages = await Promise.all(
		details.map((detail) => (detail ? importStageOf(detail) : null))
	);
	const parts: StoryPart[] = [];
	const indexOf = new Map<string, number>();
	for (const [i, stage] of stages.entries()) {
		const entry = placed[i];
		if (!(entry && stage)) {
			continue;
		}
		indexOf.set(refId(entry.placement.area), parts.length);
		const { ground, nameSpot, story } = entry.placement;
		parts.push({
			area: { ground, nameSpot, story },
			code: entry.placement.code,
			place: {
				height: entry.placement.height,
				width: entry.placement.width,
				x: entry.placement.worldX,
				y: entry.placement.worldY,
			},
			stage,
		});
	}
	const links: StoryLink[] = [];
	for (const { from, gates, to } of data.links) {
		const a = indexOf.get(refId(from));
		const b = indexOf.get(refId(to));
		if (a !== undefined && b !== undefined) {
			links.push({ from: a, gates, to: b });
		}
	}
	return mergeStory(campaign, parts, links);
}

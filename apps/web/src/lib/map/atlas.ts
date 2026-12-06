import type { EntityDetail } from "@mocodb/game-data/api";
import type {
	AreaData,
	CampaignData,
	EntityRef,
	MapMarker,
	ResolvedRef,
	Stat,
} from "@mocodb/game-data/entity";

import { artOf, artUrl, assetUrl, coverUrlOf, iconUrlOf } from "@/lib/asset";
import { apiAsset, getEntities, getEntity, getVersions } from "@/lib/game-api";
import { showStat } from "@/lib/kind-style";

import { type Glyphs, getGlyphs } from "./glyphs";
import type {
	Atlas,
	AtlasArea,
	AtlasCampaign,
	AtlasWorld,
	Category,
	Fact,
	Stage,
	StageGroup,
	StageMarker,
} from "./model";
import { CAMPAIGN_PARAM, mergeStory, type StoryPart } from "./story";

/**
 * Server side of the map app: turns the game API's records into the atlas (what
 * maps exist) and one stage (an area with its markers). Server components only.
 */

const refId = (ref: EntityRef): string => `${ref.kind}:${ref.key}`;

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

function toCampaign(campaign: EntityDetail): AtlasCampaign {
	const data = campaign.data as CampaignData;
	const stops: AtlasCampaign["stops"] = [];
	for (const placed of data.areas) {
		const resolved = campaign.linked[refId(placed.area)];
		if (resolved) {
			stops.push({
				area: toArea(resolved),
				artUrl: apiAsset(`/api/art/map/area/${resolved.slug}.webp`),
				code: placed.code,
				height: placed.height,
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
	return { links, name: campaign.name, slug: campaign.slug, stops };
}

const ATLAS_TTL_MS = 300_000;
let atlasCache: { at: number; value: Atlas } | undefined;

/** Every world and campaign with its areas. Kept for five minutes, like the API's own cache. */
export async function getAtlas(): Promise<Atlas | undefined> {
	if (atlasCache && Date.now() - atlasCache.at < ATLAS_TTL_MS) {
		return atlasCache.value;
	}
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
	const value: Atlas = {
		campaigns: atlasCampaigns,
		defaultArea: story ? `${CAMPAIGN_PARAM}${story.slug}` : fallbackArea,
		fallbackArea,
		gameVersion: versions?.latest,
		worlds: atlasWorlds,
	};
	atlasCache = { at: Date.now(), value };
	return value;
}

const TEST_PROP = /\btest\b/;
const QUEST_NPC = /^quest (.+)$/;
const TRADER = /^trader (.+)$/;
const GENERIC = /^generic (npc|interactionpoint) /;
const RIFT_DOOR = /^rift entrance/;
const DIGITS = /\s*\d+$/;

const titled = (text: string): string =>
	text.charAt(0).toUpperCase() + text.slice(1);

/**
 * Landmarks come as prop names ("quest jax", "fast travel point"). This sorts
 * them into the panel's categories and gives each a readable name. Test props
 * are left off the map.
 */
function landmark(
	raw: string
): { cat: Category; glyph?: string; label: string } | undefined {
	const label = raw.trim().toLowerCase();
	if (TEST_PROP.test(label)) {
		return;
	}
	if (label.includes("chest")) {
		return { cat: "chest", label: "Chest" };
	}
	if (RIFT_DOOR.test(label)) {
		return { cat: "rift", label: "Rift entrance" };
	}
	if (label.includes("main quest post")) {
		return { cat: "quest", label: "Main quest post" };
	}
	const quest = QUEST_NPC.exec(label);
	if (quest?.[1]) {
		return { cat: "quest", label: `Quest: ${titled(quest[1])}` };
	}
	if (label.startsWith("fast travel point")) {
		return {
			cat: "travel",
			label: label.endsWith("broken")
				? "Fast travel point (broken)"
				: "Fast travel point",
		};
	}
	if (label.startsWith("teleport gate")) {
		return {
			cat: "travel",
			label: label.endsWith("coming soon")
				? "Teleport gate (coming soon)"
				: "Teleport gate",
		};
	}
	if (label === "moco station") {
		return { cat: "travel", label: "mo.co station" };
	}
	if (label === "viewpoint") {
		return { cat: "travel", label: "Viewpoint" };
	}
	const trader = TRADER.exec(label);
	if (trader?.[1]) {
		return {
			cat: "landmark",
			glyph: "traders",
			label: `Trader: ${titled(trader[1])}`,
		};
	}
	return {
		cat: "landmark",
		label: titled(label.replace(GENERIC, "").replace(DIGITS, "")),
	};
}

const TIMER = /spawn frequency sec$/i;
const AMBUSH = /^is ambush$/i;
const seconds = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

/** Marker stats as card lines; the spawn timer goes first. */
function toFacts(stats: Stat[]): Fact[] {
	const facts: Fact[] = [];
	for (const stat of stats) {
		if (TIMER.test(stat.label) && typeof stat.value === "number") {
			facts.unshift({
				label: "Spawns every",
				lead: true,
				value: `${seconds.format(stat.value)}s`,
			});
			continue;
		}
		if (AMBUSH.test(stat.label)) {
			if (stat.value === true) {
				facts.push({ label: "Ambush", value: "Yes" });
			}
			continue;
		}
		const shown = showStat(stat);
		facts.push({ label: shown.label, value: shown.value });
	}
	return facts;
}

/** Singular names, to sit next to the game's own legend texts on a card. */
const LANDMARK_NAMES = {
	chest: "Chest",
	landmark: "Landmark",
	quest: "Quest",
	rift: "Rift",
	travel: "Travel",
} as const;

interface Sorted {
	cat: Category;
	/** Name of a legend sign that fits better than the one of the category. */
	glyph?: string;
	group: string;
	label: string;
	ref?: ResolvedRef;
}

function sortMarker(
	marker: MapMarker,
	links: Record<string, ResolvedRef>
): Sorted | undefined {
	if (marker.layer === "poi") {
		const mark = landmark(marker.label);
		return mark
			? {
					cat: mark.cat,
					glyph: mark.glyph,
					group: `${mark.cat}:${mark.label}`,
					label: mark.label,
				}
			: undefined;
	}
	const ref = marker.ref ? links[refId(marker.ref)] : undefined;
	return {
		cat: marker.layer,
		group: marker.ref ? refId(marker.ref) : `${marker.layer}:${marker.label}`,
		label: marker.label,
		ref,
	};
}

/** The group a first marker opens: what it is, and the picture it goes by. */
const toGroup = (sorted: Sorted, glyphs: Glyphs): StageGroup => ({
	cat: sorted.cat,
	count: 1,
	entry: sorted.ref
		? { kind: sorted.ref.kind, slug: sorted.ref.slug }
		: undefined,
	glyph:
		(sorted.glyph ? glyphs.byName.get(sorted.glyph) : undefined) ??
		glyphs.byCategory[sorted.cat],
	iconUrl: iconUrlOf(sorted.ref, 96),
	id: sorted.group,
	name: sorted.ref?.name ?? sorted.label,
});

/** The address value of a map: the slug of an area, or "rift:" or "dojo:" and the slug of that record. */
const paramOf = (entity: EntityDetail): string =>
	entity.kind === "area" ? entity.slug : `${entity.kind}:${entity.slug}`;

/** Kinds whose maps are addressed with their kind as a prefix. */
const PREFIXED_PLACES = ["rift", "dojo"] as const;

/** One area, rift, dojo or story map ready for the map, or null when no released place has that address value. */
export async function getStage(
	param: string
): Promise<Stage | null | undefined> {
	if (param.startsWith(CAMPAIGN_PARAM)) {
		return storyStage(param.slice(CAMPAIGN_PARAM.length));
	}
	const kind = PREFIXED_PLACES.find((prefix) => param.startsWith(`${prefix}:`));
	const entity = kind
		? await getEntity(kind, param.slice(kind.length + 1))
		: await getEntity("area", param);
	return entity ? stageOf(entity) : entity;
}

/** The map of an area, rift or dojo record, or null when the record has no map. */
export async function stageOf(entity: EntityDetail): Promise<Stage | null> {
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

	const markers: StageMarker[] = [];
	const groups = new Map<string, StageGroup>();
	const unplaced = new Map<string, StageGroup>();
	const tally = (into: Map<string, StageGroup>, sorted: Sorted) => {
		const group = into.get(sorted.group);
		if (group) {
			group.count += 1;
		} else {
			into.set(sorted.group, toGroup(sorted, glyphs));
		}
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
	for (const marker of map.markers) {
		const sorted = sortMarker(marker, links);
		if (!sorted) {
			continue;
		}
		// The data names it for this place and gives it no spot: no pin.
		if ((marker as { unplaced?: boolean }).unplaced) {
			tally(unplaced, sorted);
			continue;
		}
		const b = marker.bounds;
		markers.push({
			bounds: b ? [b.minX, b.minY, b.maxX, b.maxY] : undefined,
			cat: sorted.cat,
			f: sheetOf(toFacts(marker.stats)),
			g: sorted.group,
			id: marker.id,
			label: sorted.label,
			x: marker.x,
			y: marker.y,
		});
		tally(groups, sorted);
	}
	const byCountThenName = (a: StageGroup, b: StageGroup): number =>
		b.count - a.count || a.name.localeCompare(b.name);

	const campaign = data.campaign ? links[refId(data.campaign)] : undefined;
	const art = artOf(entity);
	return {
		campaign: campaign?.name,
		coverUrl: artUrl(art.cover, "640"),
		entry: { kind: entity.kind, slug: entity.slug },
		facts: sheets,
		glyphs: glyphs.byCategory,
		ground: {
			artUrl: art.map ? assetUrl(art.map.url) : undefined,
			maskUrl: entity.mapImageUrl ? apiAsset(entity.mapImageUrl) : undefined,
		},
		groups: [...groups.values()].sort(byCountThenName),
		height: map.height,
		legend: {
			boss: map.legend.boss,
			campaignBoss: map.legend.campaignBoss,
			chaosFog: map.legend.chaosFog,
			event: map.legend.event,
			monster: map.legend.monster,
			...LANDMARK_NAMES,
		},
		markers,
		name: entity.name,
		param: paramOf(entity),
		// What also has pins is already in the lists above.
		unplaced: [...unplaced.values()]
			.filter((group) => !groups.has(group.id))
			.sort(byCountThenName),
		variant: entity.variant ?? variantOf(entity.key),
		width: map.width,
		world: data.worldType,
	};
}

/** Every area of a campaign on one map, or null when no released campaign has that slug. */
async function storyStage(slug: string): Promise<Stage | null | undefined> {
	const campaign = await getEntity("campaign", slug);
	if (!campaign) {
		return campaign;
	}
	const data = campaign.data as CampaignData;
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
		details.map((detail) => (detail ? stageOf(detail) : null))
	);
	const parts: StoryPart[] = [];
	const indexOf = new Map<string, number>();
	for (const [i, stage] of stages.entries()) {
		const entry = placed[i];
		if (!(entry && stage)) {
			continue;
		}
		indexOf.set(refId(entry.placement.area), parts.length);
		parts.push({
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
	const links: [number, number][] = [];
	for (const { from, to } of data.links) {
		const a = indexOf.get(refId(from));
		const b = indexOf.get(refId(to));
		if (a !== undefined && b !== undefined) {
			links.push([a, b]);
		}
	}
	return mergeStory(campaign, parts, links);
}

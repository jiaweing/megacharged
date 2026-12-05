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
import {
	apiAsset,
	getEntities,
	getEntity,
	getUiArt,
	getVersions,
} from "@/lib/game-api";
import { showStat } from "@/lib/kind-style";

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
	variant: variantOf(ref.key),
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
	return { areas, name: world.name, slug: world.slug };
}

function toCampaign(campaign: EntityDetail): AtlasCampaign {
	const data = campaign.data as CampaignData;
	const stops: AtlasCampaign["stops"] = [];
	for (const placed of data.areas) {
		const resolved = campaign.linked[refId(placed.area)];
		if (resolved) {
			stops.push({
				area: toArea(resolved),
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
	// The first numbered area of the first world opens by default.
	const [firstPlain] = (atlasWorlds[0]?.areas ?? [])
		.filter((area) => !area.variant && NUMBERED_AREA.test(area.key))
		.sort((a, b) =>
			a.key.localeCompare(b.key, "en", { numeric: true, sensitivity: "base" })
		);
	const value: Atlas = {
		campaigns: atlasCampaigns,
		defaultArea: firstPlain?.slug ?? atlasWorlds[0]?.areas[0]?.slug,
		gameVersion: versions?.latest,
		worlds: atlasWorlds,
	};
	atlasCache = { at: Date.now(), value };
	return value;
}

/**
 * Names of the game's map legend glyphs that fit each category, best first.
 * The API lists them as "glyph-<name>".
 */
const GLYPH_NAMES: Record<Category, string[]> = {
	boss: ["boss"],
	campaignBoss: ["campaign-boss", "boss"],
	chaosFog: ["chaos-fog", "encounter"],
	chest: ["chest"],
	event: ["event"],
	landmark: ["npc", "bonfire"],
	monster: ["monster", "enemy"],
	quest: ["quest"],
	rift: ["rift", "passage"],
	travel: ["teleport", "fast-travel"],
};

let glyphCache:
	| { at: number; value: Partial<Record<Category, string>> }
	| undefined;

/** The legend glyph of each category the API has one for. */
async function getGlyphs(): Promise<Partial<Record<Category, string>>> {
	if (glyphCache && Date.now() - glyphCache.at < ATLAS_TTL_MS) {
		return glyphCache.value;
	}
	const byName = new Map<string, string>();
	for (const item of await getUiArt()) {
		const url = item.urls["64"] || Object.values(item.urls)[0];
		if (item.group === "glyph" && url) {
			byName.set(item.name, assetUrl(url));
		}
	}
	const value: Partial<Record<Category, string>> = {};
	for (const [cat, names] of Object.entries(GLYPH_NAMES) as [
		Category,
		string[],
	][]) {
		const hit = names.find((name) => byName.has(`glyph-${name}`));
		if (hit) {
			value[cat] = byName.get(`glyph-${hit}`);
		}
	}
	glyphCache = { at: Date.now(), value };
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
function landmark(raw: string): { cat: Category; label: string } | undefined {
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
		return { cat: "landmark", label: `Trader: ${titled(trader[1])}` };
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
			? { cat: mark.cat, group: `${mark.cat}:${mark.label}`, label: mark.label }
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

/** The address value of a map: the slug of an area, or "rift:" and the slug of a rift. */
const paramOf = (entity: EntityDetail): string =>
	entity.kind === "area" ? entity.slug : `${entity.kind}:${entity.slug}`;

const RIFT_PARAM = "rift:";

/** One area or rift ready for the map, or null when no released place has that address value. */
export async function getStage(
	param: string
): Promise<Stage | null | undefined> {
	const entity = param.startsWith(RIFT_PARAM)
		? await getEntity("rift", param.slice(RIFT_PARAM.length))
		: await getEntity("area", param);
	return entity ? stageOf(entity) : entity;
}

/** The map of an area or rift record, or null when the record has no map. */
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
		const group = groups.get(sorted.group);
		if (group) {
			group.count += 1;
		} else {
			groups.set(sorted.group, {
				cat: sorted.cat,
				count: 1,
				entry: sorted.ref
					? { kind: sorted.ref.kind, slug: sorted.ref.slug }
					: undefined,
				iconUrl: iconUrlOf(sorted.ref, 96) ?? glyphs[sorted.cat],
				id: sorted.group,
				name: sorted.ref?.name ?? sorted.label,
			});
		}
	}

	const campaign = data.campaign ? links[refId(data.campaign)] : undefined;
	const art = artOf(entity);
	return {
		campaign: campaign?.name,
		coverUrl: artUrl(art.cover, "640"),
		entry: { kind: entity.kind, slug: entity.slug },
		facts: sheets,
		glyphs,
		ground: {
			artUrl: art.map ? assetUrl(art.map.url) : undefined,
			maskUrl: entity.mapImageUrl ? apiAsset(entity.mapImageUrl) : undefined,
		},
		groups: [...groups.values()].sort(
			(a, b) => b.count - a.count || a.name.localeCompare(b.name)
		),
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
		variant: variantOf(entity.key),
		width: map.width,
		world: data.worldType,
	};
}

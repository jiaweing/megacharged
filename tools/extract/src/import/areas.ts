import type {
	AreaData,
	CampaignAreaPlacement,
	CampaignData,
	EntityData,
	EntityRef,
} from "@mocodb/game-data/entity";
import { SCENE_KINDS, type SceneKind } from "@mocodb/game-data/kinds";
import { displayName, slugify } from "@mocodb/game-data/text";

import type { CsvRow } from "../csv";
import { campaignPlacement, type MapSize } from "./campaign-layout";
import {
	type CampaignName,
	campaignName,
	campaignNumberLabel,
	campaignSlug,
} from "./campaign-names";
import {
	type DraftEntity,
	draftEntity,
	type Release,
	refKey,
	statsFrom,
} from "./entity-factory";
import { type ExtractedData, num, str, type WorldFile } from "./load";
import { buildSceneMarkers, legendFor, type SpawnFound } from "./markers";
import { riftDetails } from "./rift-details";
import { type NamedItem, resolveSameNames, timeLabel } from "./same-names";
import { sceneKind } from "./scene-kind";
import {
	BATTLE_SCENES,
	sceneFacts,
	sceneMapName,
	sceneRelease,
} from "./scene-release";

/** Leading campaign map code of a scene name, for example c1_m2b. */
const CAMPAIGN_MAP_CODE = /^c\d+_m\d+b?/i;

const SCENE_STAT_COLUMNS = [
	"XpLevelReg",
	"EstimatedXpLevelReg",
	"GearScore",
	"MonsterDifficulty",
	"TimeInSeconds",
	"PlayerCount",
	"RespawnSeconds",
	"ParagonSeason",
	"oneButtonDifficulty",
] as const;

export type SpawnRecord = SpawnFound & {
	area: EntityRef;
	areaReleased: boolean;
};

export interface AreaBuild {
	entities: DraftEntity[];
	/** Map scenes whose layout image is needed, by lower-case map name. */
	images: Map<string, Uint8Array>;
	spawns: SpawnRecord[];
}

/** One area, rift or dojo row of battle_scenes.csv with its release decision. */
interface Scene extends NamedItem {
	campaignName?: CampaignName;
	campaignWorld?: WorldFile;
	kind: SceneKind;
	mapName: string;
	row: CsvRow;
	/** The variant label with "Campaign N", which the slug keeps (live links). */
	slugVariant?: string;
}

function campaignScenes(worlds: WorldFile[]): Map<string, WorldFile> {
	const byScene = new Map<string, WorldFile>();
	for (const world of worlds) {
		if (world.campaignId === undefined || world.debugOnly) {
			continue;
		}
		for (const area of world.openAreas ?? []) {
			byScene.set(area.scene, world);
		}
	}
	return byScene;
}

const campaignKey = (world: WorldFile): string =>
	`campaign_${world.campaignId}`;

/** Every area, rift and dojo row with the release decision of its own flags. */
function readScenes(data: ExtractedData, worlds: WorldFile[]): Scene[] {
	const facts = sceneFacts(data, worlds);
	const campaignOf = campaignScenes(worlds);
	const names = new Map(
		[...new Set(campaignOf.values())].map((world) => [
			world,
			campaignName(data, world),
		])
	);
	const scenes: Scene[] = [];
	for (const entry of data.table(BATTLE_SCENES).entries) {
		const row: CsvRow = entry.rows[0] ?? {};
		const kind = sceneKind(entry.name, row);
		const mapName = sceneMapName(row);
		if (!(kind && mapName)) {
			continue;
		}
		const campaignWorld = campaignOf.get(entry.name);
		scenes.push({
			campaignName: campaignWorld ? names.get(campaignWorld) : undefined,
			campaignWorld,
			key: entry.name,
			kind,
			mapName,
			name: displayName(data.text(row.TID) ?? entry.name),
			rank: facts.progression.has(entry.name) ? 1 : 0,
			release: sceneRelease(data, facts, kind, entry.name, row),
			row,
		});
	}
	return scenes;
}

const tierLabel = (row: CsvRow): string | undefined => {
	const tier = num(row.oneButtonDifficulty);
	return tier !== undefined && tier > 0 ? `Tier ${tier}` : undefined;
};

/**
 * What the game's flags say about scenes with the same name: the campaign a
 * copy belongs to, its time limit when the limits differ, its difficulty tier.
 * `campaignLabel` names the campaign part.
 */
function sceneLabels(
	group: Scene[],
	campaignLabel: (name: CampaignName) => string
): string[] {
	const limits = new Set(group.map((scene) => num(scene.row.TimeInSeconds)));
	return group.map((scene) =>
		[
			scene.campaignName ? campaignLabel(scene.campaignName) : undefined,
			limits.size > 1 ? timeLabel(num(scene.row.TimeInSeconds)) : undefined,
			tierLabel(scene.row),
		]
			.filter((part) => part !== undefined)
			.join(", ")
	);
}

/**
 * Gives same-name scenes their variant labels, with the campaign's name, and
 * keeps the labels with "Campaign N" for the slugs the site has always used.
 */
function labelSameNames(scenes: Scene[]): void {
	resolveSameNames(scenes, (group) => {
		const old = sceneLabels(group, (name) => campaignNumberLabel(name.number));
		group.forEach((scene, index) => {
			scene.slugVariant = old[index];
		});
		return sceneLabels(group, (name) => name.variant);
	});
}

/** Shared inputs and outputs of one buildAreas run. */
interface SceneContext {
	build: AreaBuild;
	data: ExtractedData;
	legend: ReturnType<typeof legendFor>;
	/** Size of each area's own map, by scene key, for the campaign layout. */
	mapSizes: Map<string, MapSize>;
	releasedAreas: Set<string>;
	worldAreas: Map<string, EntityRef[]>;
}

/** A scene with its map read, before its record is drafted. */
interface MappedScene {
	areaData: AreaData;
	scene: Scene;
	spawns: SpawnFound[];
}

/** Reads the map of one area, rift or dojo and keeps its image and spawns. */
function mapScene(ctx: SceneContext, scene: Scene): MappedScene {
	const { data, build } = ctx;
	const { campaignWorld, kind, mapName, release, row } = scene;
	const ref: EntityRef = { key: scene.key, kind };
	const map = data.map(mapName);
	if (map) {
		ctx.mapSizes.set(scene.key, { height: map.height, width: map.width });
	}
	const markers = map
		? buildSceneMarkers(
				data,
				map,
				campaignWorld !== undefined,
				data.manifest.mapTilePixels,
				ctx.legend
			)
		: undefined;
	for (const spawn of markers?.spawns ?? []) {
		build.spawns.push({ ...spawn, area: ref, areaReleased: release.released });
	}
	const image = release.released && map ? data.mapImage(mapName) : undefined;
	if (image) {
		build.images.set(mapName, image);
	}
	const sceneType = str(row.SceneType) ?? "";
	const worldType = str(row.WorldType);
	if (release.released) {
		ctx.releasedAreas.add(refKey(ref));
		if (worldType) {
			ctx.worldAreas.set(worldType, [
				...(ctx.worldAreas.get(worldType) ?? []),
				ref,
			]);
		}
	}
	const areaData: AreaData = {
		campaign: campaignWorld
			? { key: campaignKey(campaignWorld), kind: "campaign" }
			: undefined,
		gameMode: str(row.GameMode),
		map: markers?.map,
		scene: mapName,
		sceneType,
		worldType,
	};
	return { areaData, scene, spawns: markers?.spawns ?? [] };
}

/**
 * The record of one mapped scene. `creatures` holds the "kind:key" of every
 * monster, boss and event record of the build, for the random event links.
 */
function sceneEntity(
	data: ExtractedData,
	{ areaData, scene, spawns }: MappedScene,
	creatures: Set<string>
): DraftEntity {
	const { kind, mapName, release, row } = scene;
	const { sceneType, worldType } = areaData;
	const sceneData: EntityData =
		kind === "area"
			? areaData
			: { ...areaData, ...riftDetails(data, row, spawns, creatures) };
	return draftEntity({
		data: sceneData,
		gameVersion: data.manifest.gameVersion,
		key: scene.key,
		keywords: [
			worldType ?? "",
			sceneType,
			mapName,
			scene.campaignName ? campaignNumberLabel(scene.campaignName.number) : "",
		],
		kind,
		name: scene.name,
		nameKey: str(row.TID),
		refs: [
			...(worldType ? [{ key: worldType, kind: "world" as const }] : []),
			...(areaData.campaign ? [areaData.campaign] : []),
		],
		release,
		slug:
			scene.variant && scene.slugVariant
				? slugify(`${scene.name} ${scene.slugVariant}`)
				: undefined,
		stats: statsFrom(row, "battle_scenes", SCENE_STAT_COLUMNS),
		variant: scene.variant,
	});
}

/** Builds areas, rifts, dojos, worlds and campaigns, with their maps and the spawns on them. */
export function buildAreas(data: ExtractedData): AreaBuild {
	const worlds = data.worlds();
	const scenes = readScenes(data, worlds);
	for (const kind of SCENE_KINDS) {
		labelSameNames(scenes.filter((scene) => scene.kind === kind));
	}
	const ctx: SceneContext = {
		build: { entities: [], images: new Map(), spawns: [] },
		data,
		legend: legendFor(data),
		mapSizes: new Map(),
		releasedAreas: new Set(),
		worldAreas: new Map(),
	};
	const mapped = scenes.map((scene) => mapScene(ctx, scene));
	const creatures = new Set(
		ctx.build.spawns.map((spawn) => refKey(spawn.group))
	);
	const { entities } = ctx.build;
	entities.push(...mapped.map((item) => sceneEntity(data, item, creatures)));
	for (const [worldType, areas] of ctx.worldAreas) {
		entities.push(
			draftEntity({
				data: { areas },
				gameVersion: data.manifest.gameVersion,
				key: worldType,
				kind: "world",
				name: worldType,
				refs: areas,
				release: {
					released: true,
					rule: "has released areas, rifts or dojos (battle_scenes.WorldType)",
				},
			})
		);
	}
	entities.push(
		...buildCampaigns(data, worlds, ctx.releasedAreas, ctx.mapSizes)
	);
	return ctx.build;
}

const scenePrefix = (scene: string): string =>
	CAMPAIGN_MAP_CODE.exec(scene)?.[0].toLowerCase() ?? scene.toLowerCase();

function buildCampaigns(
	data: ExtractedData,
	worlds: WorldFile[],
	releasedAreas: Set<string>,
	mapSizes: Map<string, MapSize>
): DraftEntity[] {
	const out: DraftEntity[] = [];
	for (const world of worlds) {
		if (world.campaignId === undefined) {
			continue;
		}
		const areas: CampaignAreaPlacement[] = (world.openAreas ?? []).map((area) =>
			campaignPlacement(area, mapSizes.get(area.scene))
		);
		const byPrefix = new Map(
			areas.map((placement) => [
				scenePrefix(placement.area.key),
				placement.area,
			])
		);
		const links: CampaignData["links"] = [];
		for (const network of world.teleportNetworks ?? []) {
			const [from, to] = network.name
				.split("<->")
				.map((part) => byPrefix.get(scenePrefix(part.trim())));
			if (from && to) {
				links.push({ from, to });
			}
		}
		const anyReleased = areas.some((placement) =>
			releasedAreas.has(refKey(placement.area))
		);
		const flagged = world.disabled === true || world.debugOnly === true;
		const release: Release =
			anyReleased && !flagged
				? {
						released: true,
						rule: "worlds json: not disabled, not debug, has released areas",
					}
				: {
						released: false,
						rule: flagged
							? "hidden: disabled or debugOnly in worlds json"
							: "hidden: no released areas",
					};
		const name = campaignName(data, world);
		out.push(
			draftEntity({
				data: {
					areas,
					code: world.code,
					kindLabel: name.kindLabel,
					links,
					number: name.number,
				},
				gameVersion: data.manifest.gameVersion,
				key: campaignKey(world),
				keywords: [campaignNumberLabel(name.number)],
				kind: "campaign",
				name: name.name,
				nameKey: name.nameKey,
				refs: areas.map((placement) => placement.area),
				release,
				slug: campaignSlug(name),
				stats: [
					{ label: "Areas", source: "worlds.openAreas", value: areas.length },
				],
			})
		);
	}
	return out;
}

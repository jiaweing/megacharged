import type {
	AreaData,
	CampaignAreaPlacement,
	CampaignData,
	EntityRef,
} from "@mocodb/game-data/entity";
import type { EntityKind } from "@mocodb/game-data/kinds";
import { isAllowlisted, NOT_LIVE_NAME } from "@mocodb/game-data/release";

import type { CsvRow, TableEntry } from "../csv";
import {
	type DraftEntity,
	draftEntity,
	type Release,
	refKey,
	statsFrom,
} from "./entity-factory";
import { type ExtractedData, num, str, type WorldFile } from "./load";
import { buildSceneMarkers, legendFor, type SpawnFound } from "./markers";

export const BATTLE_SCENES = "csv_logic/battle_scenes";

const AREA_SCENE_TYPES = new Set(["OpenWorld"]);
const RIFT_SCENE_TYPES = new Set(["Dungeon", "Arena"]);
const TEST_WORLD_TYPE = "Testing";
/** ParagonSeason value the data uses for scenes that are parked for later. */
const PARKED_SEASON = 99;
const SCENE_DIR_PREFIX = /^scene\//;
const JSON_SUFFIX = /\.json$/;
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

export const sceneMapName = (row: CsvRow): string | undefined =>
	str(row.SceneJSON)
		?.replace(SCENE_DIR_PREFIX, "")
		.replace(JSON_SUFFIX, "")
		.toLowerCase();

/** Release rule for scenes: the data's own flags, then the allowlist. */
export function sceneRelease(
	data: ExtractedData,
	kind: EntityKind,
	name: string,
	row: CsvRow
): Release {
	const mapName = sceneMapName(row) ?? "";
	const blockers: string[] = [];
	if (row.Disabled === true) {
		blockers.push("Disabled");
	}
	if (str(row.WorldType) === TEST_WORLD_TYPE) {
		blockers.push("WorldType Testing");
	}
	if (num(row.ParagonSeason) === PARKED_SEASON) {
		blockers.push(`ParagonSeason ${PARKED_SEASON}`);
	}
	if (NOT_LIVE_NAME.test(name) || NOT_LIVE_NAME.test(mapName)) {
		blockers.push("test or debug name");
	}
	if (!data.text(row.TID)) {
		blockers.push("no English name");
	}
	if (blockers.length === 0) {
		return {
			released: true,
			rule: "battle_scenes flags: enabled, not a test scene, has an English name",
		};
	}
	if (isAllowlisted(kind, name)) {
		return { released: true, rule: "release allowlist" };
	}
	return { released: false, rule: `hidden: ${blockers.join(", ")}` };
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

const sceneKind = (sceneType: string): EntityKind | undefined => {
	if (AREA_SCENE_TYPES.has(sceneType)) {
		return "area";
	}
	return RIFT_SCENE_TYPES.has(sceneType) ? "rift" : undefined;
};

/** Shared inputs and outputs of one buildAreas run. */
interface SceneContext {
	build: AreaBuild;
	campaignOf: Map<string, WorldFile>;
	data: ExtractedData;
	legend: ReturnType<typeof legendFor>;
	releasedAreas: Set<string>;
	worldAreas: Map<string, EntityRef[]>;
}

/** Builds one area or rift row of battle_scenes, with its map, image and spawns. */
function buildScene(ctx: SceneContext, entry: TableEntry): void {
	const { data, build } = ctx;
	const row = entry.rows[0] ?? {};
	const sceneType = str(row.SceneType) ?? "";
	const kind = sceneKind(sceneType);
	const mapName = sceneMapName(row);
	if (!(kind && mapName)) {
		return;
	}
	const ref: EntityRef = { key: entry.name, kind };
	const release = sceneRelease(data, kind, entry.name, row);
	const campaignWorld = ctx.campaignOf.get(entry.name);
	const map = data.map(mapName);
	const scene = map
		? buildSceneMarkers(
				data,
				map,
				campaignWorld !== undefined,
				data.manifest.mapTilePixels,
				ctx.legend
			)
		: undefined;
	for (const spawn of scene?.spawns ?? []) {
		build.spawns.push({ ...spawn, area: ref, areaReleased: release.released });
	}
	const image = release.released && map ? data.mapImage(mapName) : undefined;
	if (image) {
		build.images.set(mapName, image);
	}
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
		map: scene?.map,
		scene: mapName,
		sceneType,
		worldType,
	};
	build.entities.push(
		draftEntity({
			data: areaData,
			gameVersion: data.manifest.gameVersion,
			key: entry.name,
			keywords: [worldType ?? "", sceneType, mapName],
			kind,
			name: data.text(row.TID) ?? entry.name,
			nameKey: str(row.TID),
			refs: [
				...(worldType ? [{ key: worldType, kind: "world" as const }] : []),
				...(areaData.campaign ? [areaData.campaign] : []),
			],
			release,
			stats: statsFrom(row, "battle_scenes", SCENE_STAT_COLUMNS),
		})
	);
}

/** Builds areas, rifts, worlds and campaigns, with their maps and the spawns on them. */
export function buildAreas(data: ExtractedData): AreaBuild {
	const worlds = data.worlds();
	const ctx: SceneContext = {
		build: { entities: [], images: new Map(), spawns: [] },
		campaignOf: campaignScenes(worlds),
		data,
		legend: legendFor(data),
		releasedAreas: new Set(),
		worldAreas: new Map(),
	};
	for (const entry of data.table(BATTLE_SCENES).entries) {
		buildScene(ctx, entry);
	}
	const { entities } = ctx.build;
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
					rule: "has released areas or rifts (battle_scenes.WorldType)",
				},
			})
		);
	}
	entities.push(...buildCampaigns(data, worlds, ctx.releasedAreas));
	return ctx.build;
}

const scenePrefix = (scene: string): string =>
	CAMPAIGN_MAP_CODE.exec(scene)?.[0].toLowerCase() ?? scene.toLowerCase();

function buildCampaigns(
	data: ExtractedData,
	worlds: WorldFile[],
	releasedAreas: Set<string>
): DraftEntity[] {
	const out: DraftEntity[] = [];
	for (const world of worlds) {
		if (world.campaignId === undefined) {
			continue;
		}
		const areas: CampaignAreaPlacement[] = (world.openAreas ?? []).map(
			(area) => ({
				area: { key: area.scene, kind: "area" },
				code: area.code,
				height: area.height,
				width: area.width,
				worldX: area.worldX,
				worldY: area.worldY,
			})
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
		out.push(
			draftEntity({
				data: { areas, code: world.code, links },
				gameVersion: data.manifest.gameVersion,
				key: campaignKey(world),
				kind: "campaign",
				name: world.name ?? campaignKey(world),
				refs: areas.map((placement) => placement.area),
				release,
				stats: [
					{ label: "Areas", source: "worlds.openAreas", value: areas.length },
				],
			})
		);
	}
	return out;
}

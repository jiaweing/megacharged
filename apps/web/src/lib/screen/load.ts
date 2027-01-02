import type { EntityDetail, VersionInfo } from "@mocodb/game-data/api";
import type { EntityKind } from "@mocodb/game-data/kinds";

import type { PatchView } from "@/lib/game/patch-view";
import { getEntities, getVersions } from "@/lib/game-api";
import { kept } from "@/lib/kept";
import { getAtlas, getStage } from "@/lib/map/atlas";
import { mapTarget, toLinks } from "@/lib/map/entry-links";
import { getKindGlyphs, type KindGlyphs } from "@/lib/map/glyphs";
import {
	type Atlas,
	type LinkState,
	readLink,
	type Stage,
} from "@/lib/map/model";

import { type KindFaces, kindFaces } from "./faces";
import type { ListSeed } from "./list-seed";
import { KIND_GROUPS } from "./panel-path";

/**
 * Everything the one map screen needs from the server, for every address it
 * answers: the map picker, the map on screen, the map state of the address,
 * the count of every kind and the kind signs.
 */
export interface ScreenData {
	atlas: Atlas;
	counts: Partial<Record<EntityKind, number>>;
	/** A few pictures of each kind, for the tiles of the browse index. */
	faces: KindFaces;
	gameVersion?: string;
	glyphs: KindGlyphs;
	link: LinkState;
	stage: Stage;
	/** Every game version Megacharged has read, newest first. */
	versions: VersionInfo[];
}

/** What a panel opens with, already fetched, so the first page holds it. */
export interface ScreenSeed {
	/** What changed in the game version the address names. */
	diff?: PatchView;
	entity?: EntityDetail;
	list?: ListSeed;
}

type Query = Record<string, string | string[] | undefined>;

const FACE_KINDS = KIND_GROUPS.flatMap((group) => group.kinds);

/** The faces of every kind the browse index shows; a kind whose list did not load has none. */
async function readFaces(): Promise<KindFaces> {
	const lists = await Promise.all(FACE_KINDS.map((kind) => getEntities(kind)));
	const faces: KindFaces = {};
	FACE_KINDS.forEach((kind, index) => {
		const list = lists[index];
		if (list) {
			faces[kind] = kindFaces(kind, list);
		}
	});
	return faces;
}

/** The faces take every list of the database to pick, so they are kept once all are in. */
const loadFaces = kept(readFaces, {
	isGood: (faces) => FACE_KINDS.every((kind) => faces[kind]),
	max: 1,
	staleMs: 3_600_000,
	ttlMs: 300_000,
});

/**
 * The map a record opens on when its address names none: a place opens its
 * own map, a campaign its story map, a creature the place it spawns in most.
 */
export function homeOf(
	entity: EntityDetail
): { area: string; focus?: string } | undefined {
	if (entity.kind === "campaign") {
		return { area: `campaign:${entity.slug}` };
	}
	const target = mapTarget(entity, toLinks(entity));
	if (!target?.query.a) {
		return;
	}
	return { area: target.query.a, focus: target.query.f };
}

export async function loadScreen(
	query: Query,
	home?: { area: string; focus?: string }
): Promise<ScreenData | undefined> {
	const asked = readLink(query);
	const link: LinkState =
		asked.area || !home
			? asked
			: { ...asked, area: home.area, focus: asked.focus ?? home.focus };
	const [atlas, wanted, versions, glyphs, faces] = await Promise.all([
		getAtlas(),
		link.area ? getStage(link.area) : undefined,
		getVersions(),
		getKindGlyphs(),
		loadFaces(""),
	]);
	if (!atlas) {
		return;
	}
	// An unknown or retired map in a shared link opens the first map instead:
	// the story map of the first campaign, or one area when that cannot be built.
	const stage =
		wanted ??
		(atlas.defaultArea ? await getStage(atlas.defaultArea) : undefined) ??
		(atlas.fallbackArea && atlas.fallbackArea !== atlas.defaultArea
			? await getStage(atlas.fallbackArea)
			: undefined);
	if (!stage) {
		return;
	}
	return {
		atlas,
		counts: versions?.versions[0]?.counts ?? {},
		faces,
		gameVersion: versions?.latest ?? atlas.gameVersion,
		glyphs,
		link:
			link.area === undefined || link.area === stage.param
				? link
				: { off: link.off },
		stage,
		versions: versions?.versions ?? [],
	};
}

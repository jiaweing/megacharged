import { listDailyJobs } from "@mocodb/db/daily-job-queries";
import {
	getEntity,
	latestVersion,
	listEntities,
	mapImage,
	searchEntities,
	searchIndex,
	sitemapEntries,
} from "@mocodb/db/game-queries";
import {
	diffVersion,
	entityHistory,
	getEntityOrRemoved,
	listVersions,
} from "@mocodb/db/history-queries";
import { areaMarkers, spawnAreas } from "@mocodb/db/map-queries";
import { listStoryQuests } from "@mocodb/db/quest-queries";
import { liveStatus } from "@mocodb/db/status-queries";
import { listTargets } from "@mocodb/db/target-queries";
import {
	COMPACT_FORM,
	compactDiff,
	compactEntity,
} from "@mocodb/game-data/compact";
import { isEntityKind, SCENE_KINDS } from "@mocodb/game-data/kinds";
import { isTargetKind } from "@mocodb/game-data/targets";
import { type Context, Hono } from "hono";

import { memoize } from "../memo";

const CACHE_SHORT = "public, max-age=300";
/** /api/status is read from the database at most once per 5 minutes. */
const STATUS_MEMO_MS = 5 * 60 * 1000;
/** The words a search looks through are read at most once a minute. */
const SEARCH_MEMO_MS = 60 * 1000;
const CACHE_IMAGE = "public, max-age=86400";
const PNG_SUFFIX = ".png";

/** True when the caller asked for the smaller form (?form=compact, game-data/compact.ts). */
const asksCompact = (c: Context): boolean =>
	c.req.query("form") === COMPACT_FORM;

/**
 * Read-only game data API. Every handler goes through @mocodb/db/game-queries,
 * which only returns released records.
 */
export interface GameRouteOptions {
	/** Clock of what is remembered (tests). */
	now?: () => number;
	/** How long /api/status is remembered; 5 minutes by default. */
	statusMemoMs?: number;
}

export function createGameRoutes(options: GameRouteOptions = {}): Hono {
	const routes = new Hono();
	const status = memoize(
		liveStatus,
		options.statusMemoMs ?? STATUS_MEMO_MS,
		options.now
	);

	const words = memoize(searchIndex, SEARCH_MEMO_MS, options.now);

	routes.get("/versions", async (c) => {
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({
			latest: await latestVersion(),
			versions: await listVersions(),
		});
	});

	routes.get("/status", async (c) => {
		const live = await status();
		if (!live) {
			return c.json({ error: "no live version" }, 404);
		}
		c.header("Cache-Control", CACHE_SHORT);
		return c.json(live);
	});

	routes.get("/entities/:kind", async (c) => {
		const kind = c.req.param("kind");
		if (!isEntityKind(kind)) {
			return c.json({ error: "unknown kind" }, 404);
		}
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({ items: await listEntities(kind, c.req.query("version")) });
	});

	routes.get("/entities/:kind/:slug", async (c) => {
		const kind = c.req.param("kind");
		if (!isEntityKind(kind)) {
			return c.json({ error: "unknown kind" }, 404);
		}
		const slug = c.req.param("slug");
		const version = c.req.query("version");
		// Without a version, a record that left the game shows as it was last.
		const entity = version
			? await getEntity(kind, slug, version)
			: await getEntityOrRemoved(kind, slug);
		if (!entity) {
			return c.json({ error: "not found" }, 404);
		}
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({ entity: asksCompact(c) ? compactEntity(entity) : entity });
	});

	routes.get("/entities/:kind/:slug/history", async (c) => {
		const kind = c.req.param("kind");
		if (!isEntityKind(kind)) {
			return c.json({ error: "unknown kind" }, 404);
		}
		const history = await entityHistory(kind, c.req.param("slug"));
		if (!history) {
			return c.json({ error: "not found" }, 404);
		}
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({ history });
	});

	routes.get("/search", async (c) => {
		const query = (c.req.query("q") ?? "").trim().slice(0, 100);
		const results = await searchEntities(query, words);
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({ query, results });
	});

	routes.get("/diff/:version", async (c) => {
		const diff = await diffVersion(c.req.param("version"));
		if (!diff) {
			return c.json({ error: "unknown version" }, 404);
		}
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({ diff: asksCompact(c) ? compactDiff(diff) : diff });
	});

	routes.get("/sitemap", async (c) => {
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({ entries: await sitemapEntries() });
	});

	routes.get("/markers/:kind/:slug", async (c) => {
		const kind = c.req.param("kind");
		const markers = isEntityKind(kind)
			? await areaMarkers(kind, c.req.param("slug"))
			: undefined;
		if (!markers) {
			return c.json({ error: "not found" }, 404);
		}
		c.header("Cache-Control", CACHE_SHORT);
		return c.json(markers);
	});

	routes.get("/spawns/:kind/:slug", async (c) => {
		const kind = c.req.param("kind");
		const areas = isEntityKind(kind)
			? await spawnAreas(kind, c.req.param("slug"))
			: undefined;
		if (!areas) {
			return c.json({ error: "not found" }, 404);
		}
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({ areas });
	});

	/* Story quests and questlines; ?campaign=<slug> and one of ?area=, ?rift=, ?dojo= filter both. */
	routes.get("/quests", async (c) => {
		const places = SCENE_KINDS.flatMap((kind) => {
			const slug = c.req.query(kind);
			return slug ? [{ kind, slug }] : [];
		});
		if (places.length > 1) {
			return c.json({ error: "give one of area, rift or dojo" }, 400);
		}
		const list = await listStoryQuests({
			campaign: c.req.query("campaign"),
			place: places[0],
			version: c.req.query("version"),
		});
		if (!list) {
			return c.json({ error: "not found" }, 404);
		}
		c.header("Cache-Control", CACHE_SHORT);
		return c.json(list);
	});

	/* Daily job pools of the released campaign areas, for the campaign map checklist. */
	routes.get("/daily-jobs", async (c) => {
		c.header("Cache-Control", CACHE_SHORT);
		return c.json(await listDailyJobs(c.req.query("version")));
	});

	/* Score and time goals of released rifts and dojos; ?kind=rift or dojo, ?world=<slug>. */
	routes.get("/targets", async (c) => {
		const kind = c.req.query("kind");
		if (kind !== undefined && !isTargetKind(kind)) {
			return c.json({ error: "kind is rift or dojo" }, 400);
		}
		const list = await listTargets({
			kind,
			version: c.req.query("version"),
			world: c.req.query("world"),
		});
		if (!list) {
			return c.json({ error: "not found" }, 404);
		}
		c.header("Cache-Control", CACHE_SHORT);
		return c.json(list);
	});

	routes.get("/maps/:kind/:file", async (c) => {
		const kind = c.req.param("kind");
		const file = c.req.param("file");
		if (!(isEntityKind(kind) && file.endsWith(PNG_SUFFIX))) {
			return c.json({ error: "not found" }, 404);
		}
		const png = await mapImage(kind, file.slice(0, -PNG_SUFFIX.length));
		if (!png) {
			return c.json({ error: "not found" }, 404);
		}
		return c.body(new Uint8Array(png), 200, {
			"Cache-Control": CACHE_IMAGE,
			"Content-Type": "image/png",
		});
	});

	return routes;
}

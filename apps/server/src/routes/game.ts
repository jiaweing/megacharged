import { campaignMarkers } from "@mocodb/db/campaign-map-queries";
import {
	diffVersion,
	getEntity,
	latestVersion,
	listEntities,
	listVersions,
	mapImage,
	searchEntities,
	sitemapEntries,
} from "@mocodb/db/game-queries";
import { areaMarkers, spawnAreas } from "@mocodb/db/map-queries";
import { isEntityKind } from "@mocodb/game-data/kinds";
import { Hono } from "hono";

const CACHE_SHORT = "public, max-age=300";
const CACHE_IMAGE = "public, max-age=86400";
const PNG_SUFFIX = ".png";

/** An area's or rift's markers; a campaign's are all its areas' on one map. */
const markersOf = async (kind: string, slug: string) => {
	if (kind === "campaign") {
		return await campaignMarkers(slug);
	}
	return isEntityKind(kind) ? await areaMarkers(kind, slug) : undefined;
};

/**
 * Read-only game data API. Every handler goes through @mocodb/db/game-queries,
 * which only returns released records.
 */
export function createGameRoutes(): Hono {
	const routes = new Hono();

	routes.get("/versions", async (c) => {
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({
			latest: await latestVersion(),
			versions: await listVersions(),
		});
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
		const entity = await getEntity(
			kind,
			c.req.param("slug"),
			c.req.query("version")
		);
		if (!entity) {
			return c.json({ error: "not found" }, 404);
		}
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({ entity });
	});

	routes.get("/search", async (c) => {
		const query = (c.req.query("q") ?? "").trim().slice(0, 100);
		return c.json({ query, results: await searchEntities(query) });
	});

	routes.get("/diff/:version", async (c) => {
		const diff = await diffVersion(c.req.param("version"));
		if (!diff) {
			return c.json({ error: "unknown version" }, 404);
		}
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({ diff });
	});

	routes.get("/sitemap", async (c) => {
		c.header("Cache-Control", CACHE_SHORT);
		return c.json({ entries: await sitemapEntries() });
	});

	routes.get("/markers/:kind/:slug", async (c) => {
		const kind = c.req.param("kind");
		const markers = await markersOf(kind, c.req.param("slug"));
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

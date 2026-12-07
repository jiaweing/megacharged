import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
	type EntityArtRole,
	entityArtFile,
	entityModelFile,
	listUiArt,
	uiArtFile,
} from "@mocodb/db/art-queries";
import { fileVersion, GLB } from "@mocodb/game-data/art";
import { isEntityKind } from "@mocodb/game-data/kinds";
import { type Context, Hono } from "hono";

const WEBP = ".webp";
/** Art files are named by content hash (tools/extract/src/art/encode.ts). */
const ART_FILE = /^[0-9a-f]{20}\.webp$/;
/** 3D models are named the same way (tools/extract/src/models). */
const MODEL_FILE = /^[0-9a-f]{20}\.glb$/;
const CACHE_LIST = "public, max-age=300";
const CACHE_PINNED = "public, max-age=31536000, immutable";
const CACHE_LOOSE = "public, max-age=86400";
/** Roles served by size; a still has the sizes "1x" and "2x". */
const PICTURE_ROLES = new Set<EntityArtRole>(["cover", "icon", "still"]);

const notFound = (c: Context) => c.json({ error: "not found" }, 404);

/** "256.webp" to "256"; undefined for anything that is not a WebP name. */
const sizeOf = (file: string): string | undefined =>
	file.endsWith(WEBP) ? file.slice(0, -WEBP.length) : undefined;

/**
 * Game art from the folder the art import fills (ART_DIR). Every picture is
 * looked up through the release gate in @mocodb/db/art-queries first; the
 * folder itself is never listed or served by file name. Without a folder
 * (ART_DIR not set) no picture is found.
 */
export function createArtRoutes(artDir: string | undefined): Hono {
	const routes = new Hono();

	const send = async (c: Context, file: string | undefined) => {
		if (!(artDir && file && ART_FILE.test(file))) {
			return notFound(c);
		}
		let bytes: Uint8Array<ArrayBuffer>;
		try {
			bytes = Uint8Array.from(await readFile(join(artDir, file)));
		} catch {
			return notFound(c);
		}
		const pinned = c.req.query("v") === fileVersion(file);
		return c.body(bytes, 200, {
			"Cache-Control": pinned ? CACHE_PINNED : CACHE_LOOSE,
			"Content-Type": "image/webp",
		});
	};

	routes.get("/art/ui", async (c) => {
		c.header("Cache-Control", CACHE_LIST);
		return c.json({ items: await listUiArt() });
	});

	routes.get("/art/ui/:name/:file", async (c) => {
		const size = sizeOf(c.req.param("file"));
		return send(
			c,
			size ? await uiArtFile(c.req.param("name"), size) : undefined
		);
	});

	routes.get("/art/map/:kind/:file", async (c) => {
		const kind = c.req.param("kind");
		const slug = sizeOf(c.req.param("file"));
		if (!(isEntityKind(kind) && slug)) {
			return notFound(c);
		}
		return send(c, await entityArtFile("map", kind, slug, "full"));
	});

	routes.get("/art/model/:kind/:file", async (c) => {
		const kind = c.req.param("kind");
		const name = c.req.param("file");
		const slug = name.endsWith(GLB) ? name.slice(0, -GLB.length) : undefined;
		if (!(isEntityKind(kind) && slug)) {
			return notFound(c);
		}
		const file = await entityModelFile(kind, slug);
		if (!(artDir && file && MODEL_FILE.test(file))) {
			return notFound(c);
		}
		let bytes: Uint8Array<ArrayBuffer>;
		try {
			bytes = Uint8Array.from(await readFile(join(artDir, file)));
		} catch {
			return notFound(c);
		}
		const pinned = c.req.query("v") === fileVersion(file);
		return c.body(bytes, 200, {
			"Cache-Control": pinned ? CACHE_PINNED : CACHE_LOOSE,
			"Content-Type": "model/gltf-binary",
		});
	});

	routes.get("/art/:role/:kind/:slug/:file", async (c) => {
		const role = c.req.param("role") as EntityArtRole;
		const kind = c.req.param("kind");
		const size = sizeOf(c.req.param("file"));
		if (!(PICTURE_ROLES.has(role) && isEntityKind(kind) && size)) {
			return notFound(c);
		}
		return send(c, await entityArtFile(role, kind, c.req.param("slug"), size));
	});

	return routes;
}

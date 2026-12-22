import { isEntityKind } from "@mocodb/game-data/kinds";

import { apiOrigin, freshFetchInit, logApiFailure } from "@/lib/game-api";
import { groundOutline } from "@/lib/map/ground-encode";
import { GROUND_WIDTHS } from "@/lib/map/ground-src";

const FILE = /^[a-z0-9][a-z0-9-]{0,119}\.webp$/;
const VERSION = /^[\w-]{1,64}$/;

/** A size's width in pixels; "full" is the art's own, so it has none. */
const SIZES = new Map<string, number | undefined>([
	["full", undefined],
	...GROUND_WIDTHS.map((width) => [`${width}`, width] as const),
]);

const answer = (body: BodyInit, cache: string, type: string): Response =>
	new Response(body, {
		headers: { "Cache-Control": cache, "Content-Type": type },
	});

/**
 * The outline of a map's art (lib/map/ground-src.ts), kept by browsers and
 * the proxy as long as the art itself. Should an outline not be made, the art
 * is sent as it is: larger, drawn the same.
 */
export async function GET(
	request: Request,
	{ params }: { params: Promise<{ file: string; kind: string; size: string }> }
): Promise<Response> {
	const { file, kind, size } = await params;
	const version = new URL(request.url).searchParams.get("v");
	if (
		!(SIZES.has(size) && isEntityKind(kind) && FILE.test(file)) ||
		(version !== null && !VERSION.test(version))
	) {
		return Response.json({ error: "unknown picture" }, { status: 404 });
	}
	const path = `/art/map/${kind}/${file}`;
	let art: Response;
	try {
		art = await fetch(
			`${apiOrigin()}/api${path}${version ? `?v=${version}` : ""}`,
			freshFetchInit()
		);
	} catch (error) {
		logApiFailure(path, error);
		return Response.json({ error: "game data offline" }, { status: 503 });
	}
	if (!art.ok) {
		logApiFailure(path, art);
		return Response.json(
			{ error: art.status === 404 ? "unknown picture" : "game data offline" },
			{ status: art.status === 404 ? 404 : 503 }
		);
	}
	const cache = art.headers.get("cache-control") ?? "public, max-age=300";
	const bytes = new Uint8Array(await art.arrayBuffer());
	try {
		return answer(
			await groundOutline(bytes, SIZES.get(size)),
			cache,
			"image/webp"
		);
	} catch (error) {
		console.error("ground outline failed", path, error);
		return answer(
			bytes,
			cache,
			art.headers.get("content-type") ?? "image/webp"
		);
	}
}

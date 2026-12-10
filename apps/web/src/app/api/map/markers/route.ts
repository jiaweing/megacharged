import { getStage } from "@/lib/map/atlas";
import { stageSig } from "@/lib/map/seed-markers";

/** An area slug, or "rift:", "dojo:" or "campaign:" and a slug. */
const PARAM = /^[a-z0-9][a-z0-9:_-]{0,119}$/i;

/** Kept as long as the API's own cache, then served stale while it refreshes. */
const CACHE = "public, max-age=300, stale-while-revalidate=3600";

/**
 * Every marker of one map, for the page that carried only its first view's
 * markers (lib/map/seed-markers.ts). `sig` fingerprints the stage they belong
 * to, so the page can tell markers of a newer import from its own.
 */
export async function GET(request: Request): Promise<Response> {
	const area = new URL(request.url).searchParams.get("area");
	if (!(area && PARAM.test(area))) {
		return Response.json({ error: "unknown map" }, { status: 400 });
	}
	const stage = await getStage(area);
	if (stage === undefined) {
		return Response.json({ error: "game data offline" }, { status: 503 });
	}
	if (!stage) {
		return Response.json({ error: "unknown map" }, { status: 404 });
	}
	return Response.json(
		{ markers: stage.markers, sig: stageSig(stage) },
		{ headers: { "Cache-Control": CACHE } }
	);
}

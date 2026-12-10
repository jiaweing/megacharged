import { ENTITY_KINDS } from "@mocodb/game-data/kinds";
import { llmsText } from "@mocodb/game-data/seo";
import { hasPatchHistory } from "@mocodb/game-data/site";

import { getSitemapEntries, getVersions } from "@/lib/game-api";
import { KIND_STYLE } from "@/lib/kind-style";

/**
 * /llms.txt: the site and its record lists for language model readers, with
 * the live counts. Like the sitemap, it fails when the API does not answer
 * rather than serving wrong counts.
 */
export async function GET() {
	const [versions, entries] = await Promise.all([
		getVersions(),
		getSitemapEntries(),
	]);
	if (!(versions && entries)) {
		return new Response("The game API did not answer.", { status: 503 });
	}
	const blurbs = Object.fromEntries(
		ENTITY_KINDS.map((kind) => [kind, KIND_STYLE[kind].blurb])
	) as Record<(typeof ENTITY_KINDS)[number], string>;
	return new Response(
		llmsText({
			blurbs,
			entries,
			latest: versions.latest,
			patches: hasPatchHistory(versions.versions),
		}),
		{ headers: { "content-type": "text/plain; charset=utf-8" } }
	);
}

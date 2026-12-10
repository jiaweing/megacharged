import { buildId } from "@/lib/build-id";

/** Asked on every request, never kept by the browser, Cloudflare or Next. */
export const dynamic = "force-dynamic";

const NO_STORE = "no-store, no-cache, max-age=0, must-revalidate";

/**
 * /version.json: the build the server runs now. An open tab compares it with
 * the build its page came from (see lib/version-watch.ts).
 */
export function GET(): Response {
	return Response.json(
		{ build: buildId() },
		{
			headers: {
				"Cache-Control": NO_STORE,
				"CDN-Cache-Control": "no-store",
				"Cloudflare-CDN-Cache-Control": "no-store",
			},
		}
	);
}

import { SITE_ORIGIN, sitemapPages } from "@mocodb/game-data/site";
import type { MetadataRoute } from "next";

import { apiAsset, getSitemapEntries, getVersions } from "@/lib/game-api";

/**
 * /sitemap.xml, built at request time from the API's released records, so a
 * new import shows up without a deploy. When the API does not answer, the
 * route fails instead of serving a short list: search engines then keep the
 * last full sitemap they read. A record page names the picture on top of it
 * (an image sitemap entry), served by the game API.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	const [versions, entries] = await Promise.all([
		getVersions(),
		getSitemapEntries(),
	]);
	if (!(versions && entries)) {
		throw new Error("The game API did not answer, so there is no sitemap.");
	}
	return sitemapPages({
		entries,
		latest: versions.latest,
		versions: versions.versions,
	}).map(({ image, lastModified, path }) => ({
		...(image ? { images: [apiAsset(image)] } : {}),
		lastModified,
		url: `${SITE_ORIGIN}${path}`,
	}));
}

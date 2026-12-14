import type { SitemapEntry, VersionInfo } from "./api";
import {
	ENTITY_KINDS,
	type EntityKind,
	isEntityKind,
	KIND_INFO,
} from "./kinds";

/**
 * Public addresses of the Megacharged web app and the page list its sitemap
 * gives. Pure, so the web app and the API's release gate test build the
 * same list.
 */

/** Public origin of the web app. */
export const SITE_ORIGIN = "https://mc.jiaweing.com";

export const kindHref = (kind: EntityKind) =>
	`/db/${KIND_INFO[kind].path}` as const;

export const entityHref = (kind: EntityKind, slug: string) =>
	`/db/${KIND_INFO[kind].path}/${slug}` as const;

/** The brand kit: our logo files, colours, fonts and how to use them. */
export const BRAND_PATH = "/brand";

/** Who makes Megacharged (see LICENSE), and his site with his other work. */
export const CREATOR = {
	name: "Jia Wei",
	url: "https://jiaweing.com",
} as const;

/** The site's source code, open source on GitHub. */
export const SOURCE_REPO = "jiaweing/megacharged";
export const SOURCE_URL = `https://github.com/${SOURCE_REPO}`;

export const patchHref = (version: string) =>
	`/patches/${encodeURIComponent(version)}` as const;

/**
 * Patch notes compare a game version with the one before it, so there is
 * something to show only once two versions are imported. Until then the patch
 * pages, every link to them and the History section of a record are left out.
 * They appear by themselves when the second version is imported.
 */
export const hasPatchHistory = (
	versions: readonly unknown[] | undefined
): boolean => (versions?.length ?? 0) >= 2;

/**
 * Whether the patch page of a version lists anything: the oldest version has
 * nothing to be compared with, and a version can change no released content.
 * Such a page only says so, so search engines are asked to skip it and the
 * sitemap leaves it out.
 */
export const patchHasChanges = (
	info: Pick<VersionInfo, "changes" | "previousVersion"> | undefined
): boolean =>
	Boolean(
		info?.previousVersion &&
			info.changes &&
			Object.values(info.changes).some((count) => count > 0)
	);

/**
 * Addresses that are never for search engines: the API calls under the
 * site's own origin. The account pages are added by the web app while
 * accounts are on (apps/web/src/lib/account-routes.ts).
 */
export const PRIVATE_PATHS = ["/api/"] as const;

export interface SitePage {
	/** API path of the picture on top of a record page, when it has one. */
	image?: string;
	/** ISO time of the game data import the page shows. */
	lastModified?: string;
	/** Path from the site root, starting with a slash. */
	path: string;
}

export interface SitemapInput {
	/** Kind and slug of every released record of the latest version (GET /api/sitemap). */
	entries: readonly SitemapEntry[];
	/** Game version the entries come from (GET /api/versions "latest"). */
	latest?: string;
	/** Every imported game version (GET /api/versions "versions"). */
	versions: readonly VersionInfo[];
}

/**
 * Every public page: home, the database, the brand kit and
 * each kind list that has a released record, every released record (a world's record page is its map;
 * the old /map/<world> address redirects there), and, once there are two
 * versions to compare, the patch list with each version that changed
 * something. Records come only from `entries`, the
 * API's released list, so an unreleased record can never be named. A page
 * showing the latest data has the latest import time; a patch page has the
 * import time of its version; the brand kit shows no game data and has no date.
 * A record page names the picture on top of it, for the image sitemap.
 */
export function sitemapPages(input: SitemapInput): SitePage[] {
	const latestImport = input.versions.find(
		(info) => info.gameVersion === input.latest
	)?.importedAt;
	const page = (path: string, lastModified = latestImport): SitePage =>
		lastModified ? { lastModified, path } : { path };

	// A kind this build has no pages for (an API newer than the web app) is left out.
	const seen = new Set<string>();
	const records = input.entries.filter((entry) => {
		const id = `${entry.kind}/${entry.slug}`;
		const fresh = isEntityKind(entry.kind) && !seen.has(id);
		seen.add(id);
		return fresh;
	});
	const kinds = new Set(records.map((entry) => entry.kind));

	return [
		page("/"),
		page("/db"),
		{ path: BRAND_PATH },
		...ENTITY_KINDS.filter((kind) => kinds.has(kind)).map((kind) =>
			page(kindHref(kind))
		),
		...records.map((entry) => {
			const record = page(entityHref(entry.kind, entry.slug));
			return entry.image ? { ...record, image: entry.image } : record;
		}),
		...(hasPatchHistory(input.versions)
			? [
					page("/patches"),
					...input.versions
						.filter(patchHasChanges)
						.map((info) => page(patchHref(info.gameVersion), info.importedAt)),
				]
			: []),
	];
}

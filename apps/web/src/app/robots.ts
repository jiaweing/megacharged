import { PRIVATE_PATHS, SITE_ORIGIN } from "@mocodb/game-data/site";
import type { MetadataRoute } from "next";

/** /robots.txt: every public page may be crawled; sign in, account and checkout pages may not. */
export default function robots(): MetadataRoute.Robots {
	return {
		rules: { allow: "/", disallow: [...PRIVATE_PATHS], userAgent: "*" },
		sitemap: `${SITE_ORIGIN}/sitemap.xml`,
	};
}

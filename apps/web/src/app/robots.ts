import { PRIVATE_PATHS, SITE_ORIGIN } from "@mocodb/game-data/site";
import type { MetadataRoute } from "next";

import { accountPagesToSkip } from "@/lib/account-routes";

/** /robots.txt: every public page may be crawled; API calls and, while accounts are on, the account pages may not. */
export default function robots(): MetadataRoute.Robots {
	return {
		rules: {
			allow: "/",
			disallow: [...PRIVATE_PATHS, ...accountPagesToSkip()],
			userAgent: "*",
		},
		sitemap: `${SITE_ORIGIN}/sitemap.xml`,
	};
}

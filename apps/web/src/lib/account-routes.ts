import { ACCOUNTS_ENABLED } from "./features";

/**
 * The account pages: sign in, the profile and the checkout thank-you page.
 * They are only for search engines to skip while accounts are on.
 */
export const ACCOUNT_PAGES = ["/login", "/dashboard", "/success"] as const;

/**
 * Plan addresses a link elsewhere may still use, though the site never had a
 * page there: they land on the map too instead of on "not found".
 */
export const PLAN_ADDRESSES = ["/pricing", "/billing"] as const;

/**
 * Every account address: the pages, the plan addresses and the sign-in calls
 * behind them, which the web app passes on to the auth API.
 */
export const ACCOUNT_ROUTES = [
	...ACCOUNT_PAGES,
	...PLAN_ADDRESSES,
	"/api/auth/:path*",
] as const;

/** Where an account address goes while accounts are off: the map, the site's front page. */
export const RETIRED_DESTINATION = "/";

/**
 * The redirects next.config.ts serves before any page is looked up. While
 * accounts are off, an old bookmark, search result or e-mail link to an
 * account address lands on the map with a permanent redirect (308, so search
 * engines drop the old address) instead of a sign in form or a dead page.
 */
export const accountRedirects = (accountsEnabled = ACCOUNTS_ENABLED) =>
	accountsEnabled
		? []
		: ACCOUNT_ROUTES.map((source) => ({
				destination: RETIRED_DESTINATION,
				permanent: true,
				source,
			}));

/**
 * The account pages robots.txt asks search engines to skip: none while
 * accounts are off, since they only redirect then and crawlers should follow
 * the redirect to the map.
 */
export const accountPagesToSkip = (
	accountsEnabled = ACCOUNTS_ENABLED
): readonly string[] => (accountsEnabled ? ACCOUNT_PAGES : []);

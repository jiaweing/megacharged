/**
 * Pages the site had and took down: an old bookmark, search result or shared
 * link to one lands on the map, the site's front page, with a permanent
 * redirect (308, so search engines drop the address) instead of "not found".
 * The leaderboards page went on 10 Dec 2026; a rift's or dojo's own score and
 * time goals stay in its Targets section.
 */
export const RETIRED_PAGES = ["/leaderboards"] as const;

/** The redirects next.config.ts serves for the retired pages. */
export const retiredPageRedirects = () =>
	RETIRED_PAGES.map((source) => ({
		destination: "/",
		permanent: true,
		source,
	}));

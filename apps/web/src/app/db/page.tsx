import type { Metadata } from "next";

import { MapScreen, type ScreenQuery } from "@/components/screen/map-screen";

export const metadata: Metadata = {
	alternates: { canonical: "/db" },
	description: "Search every boss, monster, area and piece of gear in mo.co.",
	title: "Browse",
};

/**
 * The browse index: every kind of record in its four groups, in the panel
 * beside the map. "/db?q=..." opens the search on that query.
 */
export default async function BrowsePage({
	searchParams,
}: {
	searchParams: Promise<ScreenQuery>;
}) {
	return <MapScreen query={await searchParams} />;
}

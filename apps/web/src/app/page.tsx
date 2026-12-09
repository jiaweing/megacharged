import type { Metadata } from "next";

import { MapScreen, type ScreenQuery } from "@/components/screen/map-screen";

export const metadata: Metadata = {
	alternates: { canonical: "/" },
	description:
		"The interactive mo.co map: every boss, monster, event, chest and quest spot of every area, with spawn timers. Unofficial fan site.",
};

/**
 * The home page is the map, and the map is the whole app. The address
 * carries the area, the picked marker and where the map looks, so every view
 * has its own link.
 */
export default async function Home({
	searchParams,
}: {
	searchParams: Promise<ScreenQuery>;
}) {
	return <MapScreen query={await searchParams} />;
}

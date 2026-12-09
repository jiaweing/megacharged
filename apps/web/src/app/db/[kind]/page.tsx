import { KIND_INFO, kindFromPath } from "@mocodb/game-data/kinds";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { MapScreen, type ScreenQuery } from "@/components/screen/map-screen";
import { getEntities } from "@/lib/game-api";
import { KIND_STYLE, kindHref } from "@/lib/kind-style";

type Params = Promise<{ kind: string }>;

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const kind = kindFromPath((await params).kind);
	if (!kind) {
		return {};
	}
	return {
		alternates: { canonical: kindHref(kind) },
		description: `Every released ${KIND_INFO[kind].label.toLowerCase()} in mo.co. ${KIND_STYLE[kind].blurb}`,
		title: KIND_INFO[kind].plural,
	};
}

/** One kind of record as a list in the panel beside the map. */
export default async function KindPage({
	params,
	searchParams,
}: {
	params: Params;
	searchParams: Promise<ScreenQuery>;
}) {
	const kind = kindFromPath((await params).kind);
	if (!kind) {
		notFound();
	}
	const [items, query] = await Promise.all([getEntities(kind), searchParams]);
	// Without the list the panel asks the API itself and can offer a retry.
	return (
		<MapScreen
			query={query}
			seed={items ? { list: { items, kind } } : undefined}
		/>
	);
}

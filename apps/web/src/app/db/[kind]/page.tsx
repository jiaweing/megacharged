import { KIND_INFO, kindFromPath } from "@mocodb/game-data/kinds";
import { breadcrumbLd, kindListLd, SITE_NAME } from "@mocodb/game-data/seo";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { JsonLd } from "@/components/json-ld";
import { MapScreen, type ScreenQuery } from "@/components/screen/map-screen";
import { getEntities } from "@/lib/game-api";
import { kindDescription, kindHref } from "@/lib/kind-style";
import { listSeed } from "@/lib/screen/list-seed";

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
	const description = kindDescription(kind);
	const title = KIND_INFO[kind].plural;
	return {
		alternates: { canonical: kindHref(kind) },
		description,
		openGraph: {
			description,
			siteName: SITE_NAME,
			title: `${title} | ${SITE_NAME}`,
			type: "website",
			url: kindHref(kind),
		},
		title,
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
	// A kind without records (outfits before the import that brings them) has
	// no list, as Browse and the sitemap leave it out.
	if (items?.length === 0) {
		notFound();
	}
	// Without the list the panel asks the API itself and can offer a retry.
	return (
		<>
			<JsonLd data={breadcrumbLd(kind)} />
			{items ? <JsonLd data={kindListLd(kind, items)} /> : null}
			<MapScreen
				query={query}
				seed={items ? { list: listSeed(kind, items, query) } : undefined}
			/>
		</>
	);
}

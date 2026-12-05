import { KIND_INFO, kindFromPath } from "@mocodb/game-data/kinds";
import { Tag } from "@mocodb/ui/components/tag";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { KindTile, Offline, PageBand } from "@/components/game/bits";
import { ShelfList } from "@/components/game/shelf-list";
import { getEntities } from "@/lib/game-api";
import { KIND_STYLE, leadStat } from "@/lib/kind-style";
import { getKindGlyphs } from "@/lib/map/glyphs";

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
		description: `Every released ${KIND_INFO[kind].label.toLowerCase()} in mo.co. ${KIND_STYLE[kind].blurb}`,
		title: KIND_INFO[kind].plural,
	};
}

export default async function ShelfPage({ params }: { params: Params }) {
	const kind = kindFromPath((await params).kind);
	if (!kind) {
		notFound();
	}
	const [items, glyphs] = await Promise.all([
		getEntities(kind),
		getKindGlyphs(),
	]);
	const info = KIND_INFO[kind];
	const statLabel = items
		?.map((item) => leadStat(item.stats)?.label)
		.find(Boolean);

	return (
		<>
			<PageBand>
				<nav aria-label="Breadcrumb" className="mb-6">
					<Link
						className="font-black font-heading text-moco-cyan text-sm uppercase tracking-wide hover:text-white"
						href="/db"
					>
						Database
					</Link>
				</nav>
				<div className="flex items-center gap-5 md:gap-7">
					<KindTile glyph={glyphs[kind]} kind={kind} size="lg" />
					<div className="flex flex-col items-start gap-3">
						<Tag tone={KIND_STYLE[kind].tone}>
							{items ? `${items.length} released` : "Shelf"}
						</Tag>
						<h1 className="moco-display text-[clamp(2.2rem,8vw,4.5rem)] text-white">
							{info.plural}
						</h1>
					</div>
				</div>
				<p className="mt-5 max-w-xl font-medium text-lg/relaxed text-white/85">
					{KIND_STYLE[kind].blurb}
				</p>
			</PageBand>

			{items ? (
				<section className="mx-auto w-full max-w-6xl px-5 pt-2 pb-20 md:px-8 md:pb-28">
					<ShelfList glyphs={glyphs} items={items} statLabel={statLabel} />
				</section>
			) : (
				<Offline what={`the ${info.plural.toLowerCase()}`} />
			)}
		</>
	);
}

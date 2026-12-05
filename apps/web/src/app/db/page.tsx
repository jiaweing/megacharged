import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import { Tag } from "@mocodb/ui/components/tag";
import type { Metadata } from "next";
import Link from "next/link";

import {
	EntityCard,
	KindTile,
	Offline,
	PageBand,
	SearchBox,
} from "@/components/game/bits";
import { GameLogo } from "@/components/game/game-logo";
import { getVersions, search } from "@/lib/game-api";
import { KIND_STYLE, kindHref, SHELF_ORDER } from "@/lib/kind-style";
import { getKindGlyphs } from "@/lib/map/glyphs";

export const metadata: Metadata = {
	description: "Search every boss, monster, area and piece of gear in mo.co.",
	title: "Database",
};

const number = new Intl.NumberFormat("en");

export default async function DatabasePage({
	searchParams,
}: {
	searchParams: Promise<{ q?: string | string[] }>;
}) {
	const raw = (await searchParams).q;
	const query = (Array.isArray(raw) ? raw[0] : raw)?.trim() ?? "";
	const [versions, results, glyphs] = await Promise.all([
		getVersions(),
		query ? search(query) : Promise.resolve([]),
		getKindGlyphs(),
	]);

	const counts = versions?.versions[0]?.counts ?? {};
	const total = Object.values(counts).reduce((sum, n) => sum + (n ?? 0), 0);

	return (
		<>
			<PageBand>
				<div className="grid grid-cols-1 gap-7 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-10">
					<GameLogo className="md:order-last" />
					<div className="flex max-w-3xl flex-col items-start gap-5">
						<Tag tone="mint">Database</Tag>
						<h1 className="moco-display text-[clamp(2.4rem,8vw,4.75rem)] text-white">
							Look it <span className="text-moco-cyan">up</span>
						</h1>
						<p className="max-w-xl font-medium text-lg/relaxed text-white/85">
							{total > 0
								? `${number.format(total)} entries from game version ${versions?.latest}. Bosses, monsters, areas, rifts and gear, all in one place.`
								: "Bosses, monsters, areas, rifts and gear, all in one place."}
						</p>
						<SearchBox
							autoFocus={!query}
							className="max-w-2xl"
							defaultValue={query}
							size="lg"
						/>
					</div>
				</div>
			</PageBand>

			{versions === undefined ? <Offline what="the database" /> : null}

			{query && versions ? (
				<section className="mx-auto w-full max-w-6xl px-5 pt-4 pb-16 md:px-8">
					<div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
						<h2 className="text-3xl md:text-4xl">
							{results?.length ?? 0} {results?.length === 1 ? "hit" : "hits"}{" "}
							for <span className="text-heading-accent">{query}</span>
						</h2>
						{results && results.length >= 50 ? (
							<p className="font-semibold text-muted-foreground text-sm">
								Showing the first 50. Add a word to narrow it down.
							</p>
						) : null}
					</div>
					{results && results.length > 0 ? (
						<ul className="mt-8 grid gap-4 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
							{results.map((item) => (
								<li key={`${item.kind}-${item.slug}`}>
									<EntityCard glyphs={glyphs} item={item} showKind />
								</li>
							))}
						</ul>
					) : (
						<div
							className="moco-bubble mt-8 max-w-lg rounded-2xl"
							data-tone="amber"
						>
							<p className="font-black font-heading text-2xl uppercase leading-none">
								Nothing here
							</p>
							<p className="mt-2 font-semibold">
								No released entry matches that. Try a shorter word, or browse a
								shelf below.
							</p>
						</div>
					)}
				</section>
			) : null}

			{versions ? (
				<section className="mx-auto w-full max-w-6xl px-5 pt-4 pb-20 md:px-8 md:pb-28">
					<h2 className="text-3xl md:text-4xl">
						Browse the <span className="text-heading-accent">shelves</span>
					</h2>
					<ul className="mt-8 grid gap-4 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
						{SHELF_ORDER.map((kind: EntityKind) => (
							<li key={kind}>
								<Link
									className="group flex h-full items-center gap-4 rounded-2xl bg-card p-5 text-card-foreground shadow-[0_5px_0_var(--surface-lip)] outline-none transition-[translate,box-shadow] duration-100 hover:-translate-y-0.5 hover:shadow-[0_7px_0_var(--surface-lip)] focus-visible:ring-3 focus-visible:ring-ring/60 motion-reduce:transition-none"
									href={kindHref(kind)}
								>
									<KindTile
										className="transition-transform group-hover:rotate-0"
										glyph={glyphs[kind]}
										kind={kind}
									/>
									<div className="min-w-0 flex-1">
										<div className="flex items-baseline justify-between gap-3">
											<p className="font-black font-heading text-heading text-xl uppercase leading-none tracking-tight">
												{KIND_INFO[kind].plural}
											</p>
											<p className="moco-display text-heading-accent text-xl tabular-nums">
												{number.format(counts[kind] ?? 0)}
											</p>
										</div>
										<p className="mt-1.5 font-medium text-muted-foreground text-sm/snug">
											{KIND_STYLE[kind].blurb}
										</p>
									</div>
								</Link>
							</li>
						))}
					</ul>
				</section>
			) : null}
		</>
	);
}

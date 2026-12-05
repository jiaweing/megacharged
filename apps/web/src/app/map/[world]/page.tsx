import { MARKER_LAYERS } from "@mocodb/game-data/entity";
import { Tag } from "@mocodb/ui/components/tag";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Offline, PageBand, SectionHead } from "@/components/game/bits";
import { ResidentList } from "@/components/game/resident-list";
import { ShelfList } from "@/components/game/shelf-list";
import { WorldAreaCard } from "@/components/game/world-area-card";
import { placeCounts, summariseWorld, worldPlaces } from "@/lib/game/world-map";
import { getEntities, getEntity } from "@/lib/game-api";
import { entityHref, leadStat } from "@/lib/kind-style";
import { getKindGlyphs } from "@/lib/map/glyphs";
import { worldArt } from "@/lib/map/world-art";

type Params = Promise<{ world: string }>;

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const world = await getEntity("world", (await params).world);
	if (!world) {
		return { title: "World map" };
	}
	return {
		description: `Every area, rift and dojo of ${world.name} in mo.co, with the bosses and monsters that spawn in each.`,
		title: `${world.name} map`,
	};
}

function Breadcrumb({ name }: { name?: string }) {
	return (
		<nav
			aria-label="Breadcrumb"
			className="mb-6 flex items-center gap-2 font-black font-heading text-sm uppercase tracking-wide"
		>
			<Link className="text-moco-cyan hover:text-white" href="/">
				Map
			</Link>
			{name ? (
				<>
					<span aria-hidden="true" className="text-white/40">
						/
					</span>
					<span className="text-white/70">{name}</span>
				</>
			) : null}
		</nav>
	);
}

export default async function WorldMapPage({ params }: { params: Params }) {
	const world = await getEntity("world", (await params).world);
	if (world === null) {
		notFound();
	}
	if (!world) {
		return (
			<>
				<PageBand>
					<Breadcrumb />
				</PageBand>
				<Offline what="this world map" />
			</>
		);
	}

	const places = worldPlaces(world);
	const riftSlugs = new Set(places.rifts.map((rift) => rift.slug));
	const dojoSlugs = new Set(places.dojos.map((dojo) => dojo.slug));
	const [areaDetails, allRifts, allDojos, glyphs, allBosses, allMonsters] =
		await Promise.all([
			Promise.all(places.areas.map((area) => getEntity("area", area.slug))),
			places.rifts.length > 0 ? getEntities("rift") : Promise.resolve([]),
			places.dojos.length > 0 ? getEntities("dojo") : Promise.resolve([]),
			getKindGlyphs(),
			getEntities("boss"),
			getEntities("monster"),
		]);
	const { bandCover, covers, icons } = worldArt(world, areaDetails, [
		...(allBosses ?? []),
		...(allMonsters ?? []),
	]);
	const summary = summariseWorld(
		places.areas.map((link, index) => ({ detail: areaDetails[index], link }))
	);
	const rifts = allRifts?.filter((rift) => riftSlugs.has(rift.slug));
	const dojos = allDojos?.filter((dojo) => dojoSlugs.has(dojo.slug));
	const shelves = [
		{
			accent: "rifts",
			count: places.rifts.length,
			items: rifts,
			tag: "Rifts",
			tone: "blue",
			what: "the rifts of this world",
		},
		{
			accent: "dojos",
			count: places.dojos.length,
			items: dojos,
			tag: "Dojos",
			tone: "orange",
			what: "the dojos of this world",
		},
	] as const;
	const missingAreas = areaDetails.filter((detail) => !detail).length;
	const { boss: bosses, monster: monsters } = summary.residents;
	const shownLayers = MARKER_LAYERS.filter(
		(layer) => summary.totals[layer] > 0
	);

	return (
		<>
			<PageBand coverUrl={bandCover}>
				<Breadcrumb name={world.name} />
				<div className="flex max-w-3xl flex-col items-start gap-5">
					<Tag tone="mint">World map</Tag>
					<h1 className="moco-display break-words text-[clamp(2.4rem,8vw,4.75rem)] text-white">
						{world.name}
					</h1>
					<p className="max-w-xl font-medium text-lg/relaxed text-white/85">
						{placeCounts(places)}.{" "}
						{places.areas.length > 0
							? `${bosses.length} bosses and ${monsters.length} monsters spawn across its maps. Markers on its maps:`
							: "Open one for its time limit and the monsters inside."}
					</p>
					{shownLayers.length > 0 && summary.legend ? (
						<dl
							aria-label="Markers on its maps"
							className="flex flex-wrap gap-2"
						>
							{shownLayers.map((layer) => (
								<div
									className="flex items-baseline gap-2 rounded-xl bg-white/10 px-3 py-2 text-white"
									key={layer}
								>
									<dt className="font-bold text-white/75 text-xs uppercase tracking-wide">
										{summary.legend?.[layer]}
									</dt>
									<dd className="font-black font-heading text-lg tabular-nums leading-none">
										{summary.totals[layer]}
									</dd>
								</div>
							))}
						</dl>
					) : null}
					<Link
						className="font-black font-heading text-moco-cyan text-sm uppercase tracking-wide hover:text-white"
						href={entityHref("world", world.slug)}
					>
						Database entry
					</Link>
				</div>
			</PageBand>

			<div className="mx-auto flex w-full max-w-6xl flex-col gap-16 px-5 pt-2 pb-20 md:gap-20 md:px-8 md:pb-28">
				{summary.areas.length > 0 ? (
					<section className="flex flex-col gap-8">
						<SectionHead
							accent="areas"
							tag="Open areas"
							title="The"
							tone="mint"
						>
							<p className="max-w-2xl font-medium text-base/relaxed text-muted-foreground">
								Each area with its ground shape and what its map holds. Open one
								for the full map with every spawn point.
							</p>
						</SectionHead>
						{missingAreas > 0 ? (
							<p className="font-semibold text-muted-foreground text-sm">
								{missingAreas} of {places.areas.length} areas did not load, so
								their markers are not counted. Reload to try again.
							</p>
						) : null}
						<ul className="grid gap-4 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
							{summary.areas.map((area) => (
								<li key={area.link.slug}>
									<WorldAreaCard
										area={area}
										coverUrl={covers.get(area.link.slug)}
										legend={summary.legend}
									/>
								</li>
							))}
						</ul>
					</section>
				) : null}

				{bosses.length > 0 ? (
					<section className="flex flex-col gap-8">
						<SectionHead
							accent="bosses"
							tag="Bosses"
							title="Where the"
							tone="orange"
						>
							<p className="max-w-2xl font-medium text-base/relaxed text-muted-foreground">
								Every boss on this world&apos;s maps, most spawn points first.
								Tap an area to open its map at that boss.
							</p>
						</SectionHead>
						<ResidentList glyphs={glyphs} icons={icons} residents={bosses} />
					</section>
				) : null}

				{monsters.length > 0 ? (
					<section className="flex flex-col gap-8">
						<SectionHead
							accent="monsters"
							tag="Monsters"
							title="The"
							tone="violet"
						/>
						<ResidentList glyphs={glyphs} icons={icons} residents={monsters} />
					</section>
				) : null}

				{shelves.map((shelf) =>
					shelf.count > 0 ? (
						<section className="flex flex-col gap-8" key={shelf.tag}>
							<SectionHead
								accent={shelf.accent}
								tag={shelf.tag}
								title="Its"
								tone={shelf.tone}
							/>
							{shelf.items ? (
								<ShelfList
									items={shelf.items}
									statLabel={shelf.items
										.map((item) => leadStat(item.stats)?.label)
										.find(Boolean)}
								/>
							) : (
								<Offline what={shelf.what} />
							)}
						</section>
					) : null
				)}
			</div>
		</>
	);
}

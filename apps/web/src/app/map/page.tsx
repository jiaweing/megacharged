import type { EntityDetail } from "@mocodb/game-data/api";
import type { CampaignData, EntityRef } from "@mocodb/game-data/entity";
import { Tag } from "@mocodb/ui/components/tag";
import type { Metadata } from "next";
import Link from "next/link";

import {
	EntityCard,
	KindTile,
	Offline,
	PageBand,
	SectionHead,
} from "@/components/game/bits";
import { CampaignMap } from "@/components/game/campaign-map";
import type { MarkerLink } from "@/components/game/map-view";
import { getEntities, getEntity } from "@/lib/game-api";
import { entityHref } from "@/lib/kind-style";

export const metadata: Metadata = {
	description:
		"Every world, campaign and open area in mo.co, with spawns on the map.",
	title: "Map",
};

const linksOf = (entity: EntityDetail): Record<string, MarkerLink> => {
	const out: Record<string, MarkerLink> = {};
	for (const [id, ref] of Object.entries(entity.linked)) {
		out[id] = { kind: ref.kind, name: ref.name, slug: ref.slug };
	}
	for (const ref of entity.refs) {
		out[`${ref.kind}:${ref.key}`] = {
			kind: ref.kind,
			name: ref.name,
			slug: ref.slug,
		};
	}
	return out;
};

export default async function MapPage() {
	const [campaigns, worlds, areas] = await Promise.all([
		getEntities("campaign"),
		getEntities("world"),
		getEntities("area"),
	]);
	if (!(campaigns && worlds && areas)) {
		return (
			<>
				<PageBand>
					<h1 className="moco-display text-[clamp(2.4rem,8vw,4.75rem)] text-white">
						The map
					</h1>
				</PageBand>
				<Offline what="the map" />
			</>
		);
	}

	const [campaignDetails, worldDetails] = await Promise.all([
		Promise.all(campaigns.map((c) => getEntity("campaign", c.slug))),
		Promise.all(worlds.map((w) => getEntity("world", w.slug))),
	]);

	return (
		<>
			<PageBand>
				<div className="flex max-w-3xl flex-col items-start gap-5">
					<Tag tone="orange">World map</Tag>
					<h1 className="moco-display text-[clamp(2.4rem,8vw,4.75rem)] text-white">
						Where the <span className="text-moco-mint">chaos</span> is
					</h1>
					<p className="max-w-xl font-medium text-lg/relaxed text-white/85">
						{worlds.length} worlds and {areas.length} open areas. Open any area
						to see every spawn point, boss and landmark on its map.
					</p>
				</div>
			</PageBand>

			<div className="mx-auto flex w-full max-w-6xl flex-col gap-16 px-5 pt-2 pb-20 md:gap-20 md:px-8 md:pb-28">
				{campaignDetails.map((campaign) =>
					campaign ? (
						<section className="flex flex-col gap-8" key={campaign.slug}>
							<SectionHead tag="Campaign" title={campaign.name} tone="blue">
								<p className="max-w-2xl font-medium text-base/relaxed text-muted-foreground">
									The story route, area by area. The numbers are the order the
									campaign opens them in. Tap an area to open its map.
								</p>
							</SectionHead>
							<CampaignMap
								data={campaign.data as CampaignData}
								links={linksOf(campaign)}
							/>
						</section>
					) : null
				)}

				<section className="flex flex-col gap-8">
					<SectionHead accent="world" tag="Worlds" title="Pick a" tone="mint" />
					<ul className="grid gap-5 *:min-w-0 md:grid-cols-2">
						{worldDetails.map((world, index) => {
							if (!world) {
								return null;
							}
							const refs = (world.data as { areas?: EntityRef[] }).areas ?? [];
							const links = linksOf(world);
							const resolved = refs
								.map((ref) => links[`${ref.kind}:${ref.key}`])
								.filter((l): l is MarkerLink => !!l);
							const areaLinks = resolved.filter((l) => l.kind === "area");
							const riftCount = resolved.filter(
								(l) => l.kind === "rift"
							).length;
							const tone = index % 2 === 0 ? "violet" : "blue";
							return (
								<li key={world.slug}>
									<div
										className="moco-bubble flex h-full flex-col gap-4 rounded-3xl"
										data-tone={tone}
									>
										<div className="flex items-start justify-between gap-3">
											<Link
												className="font-black font-heading text-3xl uppercase leading-none tracking-tight hover:text-moco-mint"
												href={entityHref("world", world.slug)}
											>
												{world.name}
											</Link>
											<KindTile
												className="bg-white text-moco-navy"
												kind="world"
												size="sm"
											/>
										</div>
										<p className="font-bold text-sm text-white/80">
											{areaLinks.length} areas, {riftCount} rifts
										</p>
										{areaLinks.length > 0 ? (
											<ul className="flex flex-wrap gap-2">
												{areaLinks.slice(0, 8).map((area) => (
													<li key={area.slug}>
														<Link
															className="inline-flex rounded-lg bg-white/15 px-2.5 py-1 font-bold text-sm hover:bg-white hover:text-moco-navy"
															href={entityHref(area.kind, area.slug)}
														>
															{area.name}
														</Link>
													</li>
												))}
												{areaLinks.length > 8 ? (
													<li>
														<Link
															className="inline-flex rounded-lg bg-moco-mint px-2.5 py-1 font-black text-moco-navy text-sm"
															href={entityHref("world", world.slug)}
														>
															+{areaLinks.length - 8} more
														</Link>
													</li>
												) : null}
											</ul>
										) : null}
									</div>
								</li>
							);
						})}
					</ul>
				</section>

				<section className="flex flex-col gap-8">
					<SectionHead
						accent="area"
						tag="Open areas"
						title="Every"
						tone="orange"
					/>
					<ul className="grid gap-4 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
						{areas.map((area) => (
							<li key={area.slug}>
								<EntityCard item={area} />
							</li>
						))}
					</ul>
				</section>
			</div>
		</>
	);
}

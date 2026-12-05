import { MARKER_LAYERS, type MarkerLayer } from "@mocodb/game-data/entity";
import { Chip } from "@mocodb/ui/components/tag";
import { cn } from "@mocodb/ui/lib/utils";
import Link from "next/link";
import type { WorldArea } from "@/lib/game/world-map";
import { apiAsset } from "@/lib/game-api";
import { entityHref } from "@/lib/kind-style";

import { KindTile } from "./bits";
import { PlacePicture } from "./place-picture";

const SHOWN_BOSSES = 3;

/**
 * One area of a world: the game's picture of it with its ground shape, how
 * many markers of each layer its map has, and the bosses that turn up there.
 * Links to the area's full map.
 */
export function WorldAreaCard({
	area,
	coverUrl,
	legend,
}: {
	area: WorldArea;
	/** Scenic art of the area from the game API. */
	coverUrl?: string;
	legend?: Record<MarkerLayer, string>;
}) {
	const { link, mapImageUrl, counts, bosses, hint } = area;
	const layers = MARKER_LAYERS.filter((layer) => counts[layer] > 0);
	const extra = bosses.length - SHOWN_BOSSES;
	return (
		<Link
			className="group flex h-full flex-col gap-4 rounded-2xl bg-card p-4 text-card-foreground shadow-[0_3px_0_var(--surface-lip)] outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
			href={entityHref(link.kind, link.slug)}
		>
			{coverUrl || mapImageUrl ? (
				<PlacePicture
					className={cn(
						"w-full rounded-xl",
						coverUrl ? "aspect-[16/9]" : "aspect-[4/3]"
					)}
					coverUrl={coverUrl}
					maskUrl={mapImageUrl ? apiAsset(mapImageUrl) : undefined}
				/>
			) : (
				<div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-moco-plum">
					<KindTile kind={link.kind} />
				</div>
			)}
			<div className="min-w-0">
				<p className="truncate font-black font-heading text-heading text-lg uppercase leading-tight tracking-tight">
					{link.name}
				</p>
				{hint ? (
					<p className="truncate font-semibold text-muted-foreground text-xs">
						{hint}
					</p>
				) : null}
			</div>
			{layers.length > 0 ? (
				<ul className="flex flex-wrap gap-1.5">
					{layers.map((layer) => (
						<li key={layer}>
							<Chip>
								{counts[layer]} {legend?.[layer] ?? layer}
							</Chip>
						</li>
					))}
				</ul>
			) : (
				<p className="font-semibold text-muted-foreground text-sm">
					No map markers for this area.
				</p>
			)}
			{bosses.length > 0 ? (
				<p className="mt-auto font-semibold text-muted-foreground text-sm">
					Bosses:{" "}
					<span className="font-black font-heading text-heading-accent">
						{bosses
							.slice(0, SHOWN_BOSSES)
							.map((boss) => boss.name)
							.join(", ")}
						{extra > 0 ? ` +${extra}` : ""}
					</span>
				</p>
			) : null}
		</Link>
	);
}

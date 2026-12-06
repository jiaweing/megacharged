import { Chip } from "@mocodb/ui/components/tag";
import Link from "next/link";
import { type Resident, visitHref } from "@/lib/game/world-map";
import { entityHref } from "@/lib/kind-style";
import type { KindGlyphs } from "@/lib/map/glyphs";

import { KindTile } from "./bits";

const SHOWN_VISITS = 6;

/**
 * Bosses or monsters of a world, each with the areas it spawns in. An area
 * link opens that area's map with one of the creature's markers selected.
 */
export function ResidentList({
	glyphs,
	icons,
	residents,
}: {
	/** Legend signs for creatures without an icon of their own. */
	glyphs?: KindGlyphs;
	/** Game icons of creatures, by "kind:slug". */
	icons?: Map<string, string>;
	residents: Resident[];
}) {
	return (
		<ul className="grid gap-4 *:min-w-0 md:grid-cols-2">
			{residents.map(({ hint, link, total, visits }) => (
				<li
					className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-[0_3px_0_var(--surface-lip)]"
					key={link.slug}
				>
					<div className="flex items-center gap-3">
						<KindTile
							glyph={glyphs?.[link.kind]}
							iconUrl={icons?.get(`${link.kind}:${link.slug}`)}
							kind={link.kind}
							plate
							size="sm"
						/>
						<div className="min-w-0 flex-1">
							<Link
								className="block truncate font-black font-heading text-heading text-lg uppercase leading-tight tracking-tight hover:text-heading-accent"
								href={entityHref(link.kind, link.slug)}
							>
								{link.name}
							</Link>
							{hint ? (
								<p className="truncate font-semibold text-muted-foreground text-xs">
									{hint}
								</p>
							) : null}
						</div>
						<span className="font-semibold text-muted-foreground text-sm">
							{total} {total === 1 ? "spawn" : "spawns"}
						</span>
					</div>
					<ul className="flex flex-wrap gap-2">
						{visits.slice(0, SHOWN_VISITS).map((visit) => (
							<li key={visit.place.slug}>
								<Link
									className="inline-flex items-center gap-2 rounded-lg bg-muted px-2.5 py-1 font-bold text-sm hover:bg-accent"
									href={visitHref(visit)}
								>
									{visit.place.name}
									{visit.hint ? (
										<span className="font-semibold text-muted-foreground text-xs">
											{visit.hint}
										</span>
									) : null}
									<Chip>{visit.count}</Chip>
								</Link>
							</li>
						))}
						{visits.length > SHOWN_VISITS ? (
							<li>
								<Link
									className="inline-flex rounded-lg px-2.5 py-1 font-bold text-muted-foreground text-sm hover:text-heading"
									href={entityHref(link.kind, link.slug)}
								>
									+{visits.length - SHOWN_VISITS} more areas
								</Link>
							</li>
						) : null}
					</ul>
				</li>
			))}
		</ul>
	);
}

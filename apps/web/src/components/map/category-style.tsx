import type { ZoneKind } from "@mocodb/game-data/zone";
import { cn } from "@mocodb/ui/lib/utils";
import {
	CloudFogIcon,
	CrownIcon,
	GiftIcon,
	type LucideIcon,
	MapPinIcon,
	OrbitIcon,
	PawPrintIcon,
	ScrollTextIcon,
	ShieldIcon,
	SirenIcon,
	SkullIcon,
	ZapIcon,
} from "lucide-react";

import {
	type Category,
	type Glyph,
	isZoneCategory,
	ZONE_CATEGORY,
} from "@/lib/map/model";

export interface CategoryStyle {
	/** Pin fill. */
	color: string;
	/** Our stand-in sign, for when the API has neither an icon nor a legend sign. */
	glyph: LucideIcon;
	/** Glyph colour on the fill. */
	ink: string;
	/** Name of the row in the side panel. */
	plural: string;
}

/**
 * Colours of the game's own map legend (csv_client/map_dots in 14.4.0): bosses
 * purple, monsters red, crates gold, rift entrances teal, friendly green.
 * Where the game uses one colour for two of our rows, the second takes a
 * colour of the game's UI art instead, so the rows stay apart. Sources are
 * listed in NOTES.md with the screenshots.
 */
export const CATEGORY_STYLE: Record<Category, CategoryStyle> = {
	boss: {
		color: "#b840fa",
		glyph: SkullIcon,
		ink: "#ffffff",
		plural: "Bosses",
	},
	campaignBoss: {
		color: "#ffc600",
		glyph: CrownIcon,
		ink: "#2d0443",
		plural: "Campaign bosses",
	},
	chaosFog: {
		color: "#ff29a5",
		glyph: CloudFogIcon,
		ink: "#ffffff",
		plural: "Chaos fog",
	},
	chest: {
		color: "#f2b407",
		glyph: GiftIcon,
		ink: "#2d0443",
		plural: "Chests",
	},
	event: {
		color: "#f96dfa",
		glyph: SirenIcon,
		ink: "#2d0443",
		plural: "Events",
	},
	// Zones take their colours from the zone stylesheet (packages/ui map-zones.css), so the legend, the
	// panel and the shapes on the map always match.
	fogArea: {
		color: "var(--zone-fog-stroke)",
		glyph: CloudFogIcon,
		ink: "var(--zone-fog-ink)",
		plural: "Chaos fog areas",
	},
	landmark: {
		color: "#896beb",
		glyph: MapPinIcon,
		ink: "#ffffff",
		plural: "Landmarks",
	},
	monster: {
		color: "#ff5331",
		glyph: PawPrintIcon,
		ink: "#ffffff",
		plural: "Monsters",
	},
	quest: {
		color: "#14d000",
		glyph: ScrollTextIcon,
		ink: "#2d0443",
		plural: "Quests",
	},
	questArea: {
		color: "var(--zone-quest-stroke)",
		glyph: ScrollTextIcon,
		ink: "var(--zone-quest-ink)",
		plural: "Quest areas",
	},
	rift: { color: "#00e5c8", glyph: OrbitIcon, ink: "#1d052a", plural: "Rifts" },
	safeArea: {
		color: "var(--zone-safe-stroke)",
		glyph: ShieldIcon,
		ink: "var(--zone-safe-ink)",
		plural: "Safe areas",
	},
	travel: {
		color: "#ffffff",
		glyph: ZapIcon,
		ink: "#2d0443",
		plural: "Travel",
	},
};

/** Zone kind of each zone category, for the data-zone-kind hook of a swatch. */
const ZONE_KIND_OF: Partial<Record<Category, ZoneKind>> = Object.fromEntries(
	Object.entries(ZONE_CATEGORY).map(([kind, cat]) => [cat, kind])
);

/**
 * The legend sample of a zone category: a small patch filled and edged like
 * the zone on the map, with the category's sign on it.
 */
function ZoneSwatch({
	cat,
	className,
	glyph,
}: {
	cat: Category;
	className?: string;
	glyph?: Glyph;
}) {
	const Fallback = CATEGORY_STYLE[cat].glyph;
	return (
		<span
			aria-hidden="true"
			className={cn(
				"moco-zone-swatch flex size-8 shrink-0 items-center justify-center",
				className
			)}
			data-zone-kind={ZONE_KIND_OF[cat]}
		>
			{glyph ? (
				<GlyphMark className="size-[62%]" glyph={glyph} />
			) : (
				<Fallback className="size-[56%] stroke-[2.5]" />
			)}
		</span>
	);
}

/**
 * A sign of the game's map legend. One-colour signs are cut out of the current
 * text colour, the others are shown as the game draws them.
 */
export function GlyphMark({
	glyph,
	className,
}: {
	glyph: Glyph;
	className?: string;
}) {
	if (glyph.tint) {
		const mask = `url("${glyph.url}") center / contain no-repeat`;
		return (
			<span
				aria-hidden="true"
				className={cn("block bg-current", className)}
				data-glyph=""
				style={{ mask, WebkitMask: mask }}
			/>
		);
	}
	return (
		// biome-ignore lint/performance/noImgElement: legend signs come from the game API at their final size
		<img
			alt=""
			className={cn("object-contain", className)}
			data-glyph=""
			decoding="async"
			height={64}
			loading="lazy"
			src={glyph.url}
			width={64}
		/>
	);
}

/**
 * The badge of a marker or a list row. A thing with a game icon is shown as
 * that icon alone, as on the map. Without one it is a square block in the
 * category colour, with the game's legend sign of the category, else our own
 * stand-in.
 */
export function CategoryBadge({
	cat,
	glyph,
	iconUrl,
	className,
}: {
	cat: Category;
	glyph?: Glyph;
	iconUrl?: string;
	className?: string;
}) {
	const { color, glyph: Fallback, ink } = CATEGORY_STYLE[cat];
	if (isZoneCategory(cat) && !iconUrl) {
		return <ZoneSwatch cat={cat} className={className} glyph={glyph} />;
	}
	if (iconUrl) {
		return (
			<span
				aria-hidden="true"
				className={cn(
					"flex size-8 shrink-0 items-center justify-center",
					className,
					"shadow-none"
				)}
			>
				{/* biome-ignore lint/performance/noImgElement: game icons come from the game API at their final size */}
				<img
					alt=""
					className="size-full object-contain drop-shadow-[0_2px_1px_rgb(29_5_42/45%)]"
					decoding="async"
					height={96}
					loading="lazy"
					src={iconUrl}
					width={96}
				/>
			</span>
		);
	}
	return (
		<span
			aria-hidden="true"
			className={cn(
				"flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-[24%]",
				className
			)}
			style={{ background: color, color: ink }}
		>
			{glyph ? (
				<GlyphMark className="size-[66%]" glyph={glyph} />
			) : (
				<Fallback className="size-[58%] stroke-[2.5]" />
			)}
		</span>
	);
}

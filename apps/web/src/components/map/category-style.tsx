import type { ZoneKind } from "@mocodb/game-data/zone";
import { cn } from "@mocodb/ui/lib/utils";
import {
	CloudFogIcon,
	CrownIcon,
	GiftIcon,
	HeartHandshakeIcon,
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

import type { CSSProperties } from "react";

import {
	type IconSource,
	iconSource,
	type MarkerType,
} from "@/lib/map/marker-types";
import {
	type Category,
	type Glyph,
	isZoneCategory,
	ZONE_CATEGORY,
} from "@/lib/map/model";

export interface CategoryStyle {
	/** Pin fill. */
	color: string;
	/**
	 * Shown only while the art API sends no signs at all (data-icon="offline").
	 * Every marker type has a game sign in lib/map/marker-types.ts.
	 */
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
		ink: "#0d0e10",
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
		ink: "#0d0e10",
		plural: "Chests",
	},
	event: {
		color: "#f96dfa",
		glyph: SirenIcon,
		ink: "#0d0e10",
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
	// The game's friendly green (#14d000) is already Quests here, so
	// friendlies take a lighter shade of it.
	friendly: {
		color: "#8fe36b",
		glyph: HeartHandshakeIcon,
		ink: "#0d0e10",
		plural: "Friendlies",
	},
	landmark: {
		color: "#238ceb",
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
		ink: "#0d0e10",
		plural: "Quests",
	},
	questArea: {
		color: "var(--zone-quest-stroke)",
		glyph: ScrollTextIcon,
		ink: "var(--zone-quest-ink)",
		plural: "Quest areas",
	},
	rift: { color: "#00e5c8", glyph: OrbitIcon, ink: "#0d0e10", plural: "Rifts" },
	safeArea: {
		color: "var(--zone-safe-stroke)",
		glyph: ShieldIcon,
		ink: "var(--zone-safe-ink)",
		plural: "Safe areas",
	},
	travel: {
		color: "#ffffff",
		glyph: ZapIcon,
		ink: "#0d0e10",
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
	hooks,
}: {
	cat: Category;
	className?: string;
	glyph?: Glyph;
	hooks: MarkerHooks;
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
			{...hooks}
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
 * text colour, the others are shown as the game draws them. The picture is a
 * CSS variable, so the design can swap in a drawn icon per marker type
 * (packages/ui map-markers.css).
 */
export function GlyphMark({
	glyph,
	className,
}: {
	glyph: Glyph;
	className?: string;
}) {
	return (
		<span
			aria-hidden="true"
			className={cn("moco-marker-sign", className)}
			data-glyph=""
			data-tint={glyph.tint ? "" : undefined}
			style={{ "--marker-sign-game": `url("${glyph.url}")` } as CSSProperties}
		/>
	);
}

/** The design hooks of a marker picture (packages/ui map-markers.css). */
export interface MarkerHooks {
	"data-icon"?: IconSource;
	"data-marker-type"?: MarkerType;
	"data-sign"?: string;
}

export const markerHooks = (thing: {
	glyph?: Glyph;
	iconUrl?: string;
	type?: MarkerType;
}): MarkerHooks =>
	thing.type
		? {
				"data-icon": iconSource({ ...thing, type: thing.type }),
				"data-marker-type": thing.type,
				"data-sign": thing.iconUrl ? undefined : thing.glyph?.name,
			}
		: {};

/**
 * The badge of a marker or a list row. A thing with a game icon is shown as
 * that icon alone, as on the map. Without one it is a square block in the
 * category colour with the game's sign of its type (lib/map/marker-types.ts),
 * and only while the art API sends no signs, the category's fallback.
 */
export function CategoryBadge({
	cat,
	glyph,
	iconUrl,
	className,
	type,
}: {
	cat: Category;
	glyph?: Glyph;
	iconUrl?: string;
	className?: string;
	/** The marker type the badge stands for, for the design hooks. */
	type?: MarkerType;
}) {
	const { color, glyph: Fallback, ink } = CATEGORY_STYLE[cat];
	const hooks = markerHooks({ glyph, iconUrl, type });
	if (isZoneCategory(cat) && !iconUrl) {
		return (
			<ZoneSwatch cat={cat} className={className} glyph={glyph} hooks={hooks} />
		);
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
				{...hooks}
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
			{...hooks}
		>
			{glyph ? (
				<GlyphMark className="size-[66%]" glyph={glyph} />
			) : (
				<Fallback className="size-[58%] stroke-[2.5]" />
			)}
		</span>
	);
}

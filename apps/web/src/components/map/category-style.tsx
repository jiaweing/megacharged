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
	SirenIcon,
	SkullIcon,
	ZapIcon,
} from "lucide-react";

import type { Category, Glyph } from "@/lib/map/model";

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

export const CATEGORY_STYLE: Record<Category, CategoryStyle> = {
	boss: {
		color: "#ff4301",
		glyph: SkullIcon,
		ink: "#ffffff",
		plural: "Bosses",
	},
	campaignBoss: {
		color: "#fdaa17",
		glyph: CrownIcon,
		ink: "#0b005a",
		plural: "Campaign bosses",
	},
	chaosFog: {
		color: "#e0218a",
		glyph: CloudFogIcon,
		ink: "#ffffff",
		plural: "Chaos fog",
	},
	chest: {
		color: "#ffe14d",
		glyph: GiftIcon,
		ink: "#0b005a",
		plural: "Chests",
	},
	event: {
		color: "#ff2d55",
		glyph: SirenIcon,
		ink: "#ffffff",
		plural: "Events",
	},
	landmark: {
		color: "#c9c3ff",
		glyph: MapPinIcon,
		ink: "#0b005a",
		plural: "Landmarks",
	},
	monster: {
		color: "#a54bff",
		glyph: PawPrintIcon,
		ink: "#ffffff",
		plural: "Monsters",
	},
	quest: {
		color: "#98f7e3",
		glyph: ScrollTextIcon,
		ink: "#0b005a",
		plural: "Quests",
	},
	rift: { color: "#5b6bff", glyph: OrbitIcon, ink: "#ffffff", plural: "Rifts" },
	travel: {
		color: "#ffffff",
		glyph: ZapIcon,
		ink: "#0b005a",
		plural: "Travel",
	},
};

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
 * The round badge of a marker or a list row: the game's icon of the thing when
 * the API has one, else the game's legend sign of its category, else our own
 * stand-in, on the category colour.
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
	let mark = <Fallback className="size-[58%] stroke-[2.5]" />;
	if (iconUrl) {
		mark = (
			// biome-ignore lint/performance/noImgElement: game icons come from the game API at their final size
			<img
				alt=""
				className="size-full object-cover"
				decoding="async"
				height={96}
				loading="lazy"
				src={iconUrl}
				width={96}
			/>
		);
	} else if (glyph) {
		mark = <GlyphMark className="size-[66%]" glyph={glyph} />;
	}
	return (
		<span
			aria-hidden="true"
			className={cn(
				"flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full",
				className
			)}
			style={{ background: color, color: ink }}
		>
			{mark}
		</span>
	);
}

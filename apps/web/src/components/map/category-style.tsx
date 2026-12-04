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

import type { Category } from "@/lib/map/model";

export interface CategoryStyle {
	/** Pin fill. */
	color: string;
	/** Stand-in glyph until the game icon of a marker has loaded, and for landmarks. */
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
 * The round badge of a marker or a list row: the game's icon when the API has
 * one, else the category glyph on the category colour.
 */
export function CategoryBadge({
	cat,
	iconUrl,
	className,
}: {
	cat: Category;
	iconUrl?: string;
	className?: string;
}) {
	const { color, glyph: Glyph, ink } = CATEGORY_STYLE[cat];
	return (
		<span
			aria-hidden="true"
			className={cn(
				"flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full",
				className
			)}
			style={{ background: color, color: ink }}
		>
			{iconUrl ? (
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
			) : (
				<Glyph className="size-[58%] stroke-[2.5]" />
			)}
		</span>
	);
}

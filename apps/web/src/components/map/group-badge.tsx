"use client";

import type { StillArt } from "@mocodb/game-data/art";
import { cn } from "@mocodb/ui/lib/utils";

import { RecordStill } from "@/components/records/record-still";
import type { MarkerType } from "@/lib/map/marker-types";
import type { Category, Glyph } from "@/lib/map/model";

import { CategoryBadge } from "./category-style";

/**
 * The picture of one thing of the map in a list: the still of its 3D model
 * when it has one, as the record cards show it, else its map badge (its game
 * icon or the sign of its type). The badge also stands in when the still
 * does not load. `className` sizes and fades both alike.
 */
export function GroupBadge({
	cat,
	className,
	glyph,
	iconUrl,
	sizes = "32px",
	still,
	type,
}: {
	cat: Category;
	className?: string;
	glyph?: Glyph;
	iconUrl?: string;
	/** The width the still takes on the page. */
	sizes?: string;
	still?: StillArt;
	type?: MarkerType;
}) {
	const badge = (
		<CategoryBadge
			cat={cat}
			className={className}
			glyph={glyph}
			iconUrl={iconUrl}
			type={type}
		/>
	);
	if (!still) {
		return badge;
	}
	return (
		<RecordStill
			className={cn("size-8 rounded-[24%] bg-moco-night", className)}
			fallback={badge}
			sizes={sizes}
			still={still}
		/>
	);
}

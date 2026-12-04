import type { CSSProperties } from "react";

/**
 * Style that cuts an element to the walkable ground of an area, using the
 * area's layout image from the API as a mask. Our own drawing of the game's
 * map data: the image is only ever a mask, never shown as is.
 *
 * "fill" stretches the ground over the element (the element already has the
 * map's aspect ratio); "contain" keeps the ground's proportions inside any box.
 */
export function layoutMask(
	imageUrl: string,
	fit: "fill" | "contain" = "fill"
): CSSProperties {
	const size = fit === "fill" ? "100% 100%" : "contain";
	return {
		maskImage: `url("${imageUrl}")`,
		maskPosition: "center",
		maskRepeat: "no-repeat",
		maskSize: size,
		WebkitMaskImage: `url("${imageUrl}")`,
		WebkitMaskPosition: "center",
		WebkitMaskRepeat: "no-repeat",
		WebkitMaskSize: size,
	};
}

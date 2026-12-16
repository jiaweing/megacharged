import type { Document, Material } from "@gltf-transform/core";

import { primitivesOf } from "./shardboss";

/**
 * How see-through the game draws a surface, read from the uber shader of
 * 14.4.0 (SPIR-V, fragment and vertex):
 *
 *   tex     = opacityTex.r                     (opacitySource 1)
 *           = vertexColour.b * opacityTex.r    (opacitySource 2)
 *   opacity = tex²                             (u_opacity with source 0)
 *   frame   = sqrt(vec4(rgb, opacity) * opacity)
 *
 * so the frame gets the surface's colour times `tex` and an alpha of `tex²`,
 * already multiplied: a soft swirl covers less of what is behind it than
 * plain glTF alpha would. The glTF alpha is `tex` (which gives the colour
 * its share in any viewer) and `extras.softOpacity` tells the site's viewer
 * to square what it covers (apps/web/src/components/game/game-light.ts).
 *
 * All textures of a material slide together:
 *
 *   uv = uv0 + u_uvScroll * seconds
 *
 * kept as `extras.uvScroll`, which the viewer plays.
 */

const VALUE_SOURCE = 0;
const TEXTURE_SOURCE = 1;
/** Opacity is the blue of the vertex colour times the opacity texture. */
const VERTEX_TEXTURE_SOURCE = 2;
/** A colour read from the vertex colour (colorSource 2) keeps its rgb. */
const VERTEX_SOURCE = 2;
const FULL = 255;

type Floats = Partial<Record<string, number>>;

export interface OpacitySource {
	/** The red of the opacity texture counts. */
	texture: boolean;
	/** The blue of the vertex colour counts. */
	vertex: boolean;
}

export function opacitySource(floats: Floats): OpacitySource {
	const source = floats.opacitySource ?? TEXTURE_SOURCE;
	return {
		texture: source !== VALUE_SOURCE,
		vertex: source === VERTEX_TEXTURE_SOURCE,
	};
}

/**
 * Moves the blue of the vertex colour to its alpha, where glTF reads
 * opacity. Its rgb stays only where the colour comes from it or a data
 * channel reads it (`keepRgb`); white otherwise, since glTF would tint by it.
 */
export function vertexOpacity(
	doc: Document,
	material: Material,
	floats: Floats,
	keepRgb: boolean
): void {
	const rgb = keepRgb || floats.colorSource === VERTEX_SOURCE;
	for (const primitive of primitivesOf(material)) {
		const colours = primitive.getAttribute("COLOR_0");
		if (!colours) {
			continue;
		}
		const out = new Uint8Array(colours.getCount() * 4).fill(FULL);
		const colour: number[] = [];
		for (let vertex = 0; vertex < colours.getCount(); vertex += 1) {
			colours.getElement(vertex, colour);
			const bytes = colour.map((value) =>
				Math.round(Math.min(1, Math.max(0, value)) * FULL)
			);
			if (rgb) {
				out.set(bytes.slice(0, 3), vertex * 4);
			}
			out[vertex * 4 + 3] = bytes[2] ?? FULL;
		}
		primitive.setAttribute(
			"COLOR_0",
			doc
				.createAccessor("opacity")
				.setType("VEC4")
				.setArray(out)
				.setNormalized(true)
				.setBuffer(colours.getBuffer())
		);
	}
}

/**
 * The slide of a material's textures, in texture widths and heights per
 * second. The material file names it once per texture slot (uvScrollA to D)
 * while the shader has one for all; where two slots disagree (the war
 * banners' glass) nothing says which one counts, so none is kept.
 */
export function uvScroll(
	vectors: Partial<Record<string, number[]>>
): [number, number] | undefined {
	const slides = ["A", "B", "C", "D"]
		.map((slot) => vectors[`uvScroll${slot}`])
		.filter((slide) => slide !== undefined);
	const [first] = slides;
	const [u = 0, v = 0] = first ?? [];
	const agree = slides.every((slide) => slide[0] === u && slide[1] === v);
	return agree && (u !== 0 || v !== 0) ? [u, v] : undefined;
}

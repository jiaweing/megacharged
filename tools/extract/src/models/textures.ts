import { basename } from "node:path";
import sharp from "sharp";
import type { ApkSource } from "../apk-source";

import type { RgbaImage } from "../art/image";
import type { ScTexture } from "../art/sc2";
import { decodeScTexture } from "../art/texture";
import type { MaterialOverride } from "./convert";
import type { PrefabVariant } from "./variant";

/** The pictures the models step reads: rig textures and texture graph outputs. */

/** The few textures the APK ships as PNG, decoded. */
export async function pngTextures(
	source: ApkSource
): Promise<Map<string, RgbaImage>> {
	const paths = source
		.assetPaths()
		.filter((asset) => asset.startsWith("sc3d/") && asset.endsWith(".png"));
	const decoded = await Promise.all(
		paths.map(async (asset) => {
			const { data: pixels, info } = await sharp(source.readAsset(asset))
				.ensureAlpha()
				.raw()
				.toBuffer({ resolveWithObject: true });
			const image: RgbaImage = {
				data: new Uint8Array(pixels),
				height: info.height,
				width: info.width,
			};
			return [asset, image] as const;
		})
	);
	return new Map(decoded);
}

export function textureReader(
	source: ApkSource,
	astcenc: string,
	pngs: Map<string, RgbaImage>
): (asset: string) => RgbaImage {
	return (asset) => {
		const png = pngs.get(asset) ?? pngs.get(`sc3d/${basename(asset)}`);
		if (png) {
			return png;
		}
		// Some materials name the artist's source PNG; the game ships it as .sctx.
		const sctx = asset.endsWith(".png")
			? `sc3d/${basename(asset).slice(0, -".png".length)}.sctx`
			: asset;
		return decodeScTexture(
			{ external: sctx } as ScTexture,
			(name) => source.readAsset(name),
			astcenc
		);
	};
}

/** Decodes a texture graph output's .sctx file. */
export const graphTextureReader =
	(astcenc: string) =>
	(sctx: Uint8Array): RgbaImage =>
		decodeScTexture(
			{ external: "graph.sctx" } as ScTexture,
			() => sctx,
			astcenc
		);

/** The variant's texture slots as convertModel takes them. */
export const overridesOf = (
	variant: PrefabVariant | undefined,
	decode: (sctx: Uint8Array) => RgbaImage
): MaterialOverride[] =>
	(variant?.blocks ?? []).map((block) => ({
		names: block.names,
		slots: Object.fromEntries(
			Object.entries(block.slots).map(([slot, { output }]) => [
				slot,
				{ key: `graph:${output.id}`, read: () => decode(output.texture) },
			])
		),
	}));

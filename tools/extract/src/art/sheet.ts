import type { RgbaImage } from "./image";
import { collectTriangles, nativeScale, rasterize } from "./render";
import { parseSc1, scVersion } from "./sc1";
import { parseSc2, type ScFile } from "./sc2";
import { decodeScTexture } from "./texture";

/** Decoded atlases kept per sheet (a 4096 px atlas is 64 MB as RGBA). */
const MAX_TEXTURES = 8;
const SC_EXTENSION = /\.sc$/;

/**
 * One .sc file with its textures, decoded on first use. `readAsset` reads a
 * file next to the .sc in the APK's sc/ folder.
 */
export class SpriteSheet {
	readonly file: string;
	readonly sc: ScFile;
	private readonly astcenc: string;
	private readonly readAsset: (name: string) => Uint8Array;
	private readonly textures = new Map<number, RgbaImage>();

	constructor(
		file: string,
		readAsset: (name: string) => Uint8Array,
		astcenc: string
	) {
		this.file = file;
		this.readAsset = readAsset;
		this.astcenc = astcenc;
		const bytes = readAsset(file);
		this.sc =
			scVersion(bytes) <= 4
				? parseSc1(bytes, () =>
						readAsset(file.replace(SC_EXTENSION, "_tex.sc"))
					)
				: parseSc2(bytes);
	}

	has(name: string): boolean {
		return this.sc.exports.has(name);
	}

	exportNames(): string[] {
		return [...this.sc.exports.keys()];
	}

	/** Decoded textures, most recently used last; at most MAX_TEXTURES kept. */
	private texture(index: number): RgbaImage {
		let image = this.textures.get(index);
		if (image) {
			this.textures.delete(index);
		} else {
			const texture = this.sc.textures[index];
			if (!texture) {
				throw new Error(`${this.file} has no texture ${index}`);
			}
			image = decodeScTexture(texture, this.readAsset, this.astcenc);
			if (this.textures.size >= MAX_TEXTURES) {
				const oldest = this.textures.keys().next().value;
				if (oldest !== undefined) {
					this.textures.delete(oldest);
				}
			}
		}
		this.textures.set(index, image);
		return image;
	}

	/** Frees every decoded texture. */
	release(): void {
		this.textures.clear();
	}

	/** Frame 0 of an export at the atlas' own density; undefined when it draws nothing. */
	render(name: string): RgbaImage | undefined {
		const id = this.sc.exports.get(name);
		if (id === undefined) {
			throw new Error(`${this.file} has no export ${name}`);
		}
		const triangles = collectTriangles(this.sc, id);
		if (triangles.length === 0) {
			return;
		}
		const textures: RgbaImage[] = [];
		for (const { texture } of triangles) {
			if (!textures[texture]) {
				textures[texture] = this.texture(texture);
			}
		}
		const image = rasterize(
			triangles,
			textures,
			nativeScale(triangles, textures)
		);
		return image.width > 0 ? image : undefined;
	}
}

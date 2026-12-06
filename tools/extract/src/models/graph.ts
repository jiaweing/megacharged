import type { RgbaImage } from "../art/image";

/**
 * Texture graphs (.tgbin) are FlatBuffers whose outputs are whole .sctx
 * textures ("texture0", "texture1", ...): the finished, tinted textures of
 * one prefab variant. The file names the textures they replace only by hash,
 * so each output is matched to the rig texture it replaces by its picture:
 * a tinted base colour keeps the light and dark areas of the grey original,
 * an emission map its black background.
 */

const SCTX_ID = [0x53, 0x43, 0x54, 0x58] as const;
/** The identifier sits after the size prefix and the root offset. */
const ID_OFFSET = 8;
const GRID = 48;
const MIN_MATCH = 0.6;

/** The .sctx files inside a texture graph, in file order. */
export function graphTextures(bytes: Uint8Array): Uint8Array[] {
	const starts: number[] = [];
	for (let i = ID_OFFSET; i + SCTX_ID.length <= bytes.length; i += 1) {
		if (SCTX_ID.every((byte, k) => bytes[i + k] === byte)) {
			starts.push(i - ID_OFFSET);
		}
	}
	return starts.map((start, index) =>
		bytes.subarray(start, starts[index + 1] ?? bytes.length)
	);
}

/** Mean luminance on a GRID x GRID raster. */
function lumaGrid(image: RgbaImage): Float64Array {
	const out = new Float64Array(GRID * GRID);
	for (let gy = 0; gy < GRID; gy += 1) {
		for (let gx = 0; gx < GRID; gx += 1) {
			const x0 = Math.floor((gx * image.width) / GRID);
			const x1 = Math.max(x0 + 1, Math.floor(((gx + 1) * image.width) / GRID));
			const y0 = Math.floor((gy * image.height) / GRID);
			const y1 = Math.max(y0 + 1, Math.floor(((gy + 1) * image.height) / GRID));
			let sum = 0;
			let count = 0;
			for (let y = y0; y < y1; y += 2) {
				for (let x = x0; x < x1; x += 2) {
					const at = (y * image.width + x) * 4;
					sum +=
						0.299 * (image.data[at] as number) +
						0.587 * (image.data[at + 1] as number) +
						0.114 * (image.data[at + 2] as number);
					count += 1;
				}
			}
			out[gy * GRID + gx] = count ? sum / count : 0;
		}
	}
	return out;
}

function correlation(a: Float64Array, b: Float64Array): number {
	const n = a.length;
	let meanA = 0;
	let meanB = 0;
	for (let i = 0; i < n; i += 1) {
		meanA += a[i] as number;
		meanB += b[i] as number;
	}
	meanA /= n;
	meanB /= n;
	let cov = 0;
	let varA = 0;
	let varB = 0;
	for (let i = 0; i < n; i += 1) {
		const da = (a[i] as number) - meanA;
		const db = (b[i] as number) - meanB;
		cov += da * db;
		varA += da * da;
		varB += db * db;
	}
	return varA > 0 && varB > 0 ? cov / Math.sqrt(varA * varB) : 0;
}

/**
 * Pairs each graph output with the rig texture it replaces, best matches
 * first, each at most once. Returns texture asset to replacement picture.
 */
export function matchGraph(
	outputs: RgbaImage[],
	originals: Map<string, RgbaImage>,
	baseColor?: string
): Map<string, RgbaImage> {
	const grids = new Map(
		[...originals].map(([asset, image]) => {
			const luma = lumaGrid(image);
			return [asset, { edges: edgeGrid(luma), luma }] as const;
		})
	);
	const pairs: { asset: string; output: number; score: number }[] = [];
	for (const [index, output] of outputs.entries()) {
		const luma = lumaGrid(output);
		const edges = edgeGrid(luma);
		for (const [asset, original] of grids) {
			pairs.push({
				asset,
				output: index,
				score: Math.max(
					correlation(luma, original.luma),
					correlation(edges, original.edges)
				),
			});
		}
	}
	pairs.sort((a, b) => b.score - a.score);
	const used = new Set<number>();
	const out = new Map<string, RgbaImage>();
	for (const { asset, output, score } of pairs) {
		if (score < MIN_MATCH || used.has(output) || out.has(asset)) {
			continue;
		}
		used.add(output);
		out.set(asset, outputs[output] as RgbaImage);
	}
	// The graph's first output is the tinted base colour; tinting can turn
	// light areas dark, so it may not pass the picture test above.
	const [first] = outputs;
	if (baseColor && first && !used.has(0) && !out.has(baseColor)) {
		out.set(baseColor, first);
	}
	return out;
}

/** Gradient strength of a luminance grid: where UV islands and details end. */
function edgeGrid(luma: Float64Array): Float64Array {
	const out = new Float64Array(luma.length);
	for (let y = 0; y < GRID; y += 1) {
		for (let x = 0; x < GRID; x += 1) {
			const at = (dx: number, dy: number) =>
				luma[
					Math.min(GRID - 1, Math.max(0, y + dy)) * GRID +
						Math.min(GRID - 1, Math.max(0, x + dx))
				] as number;
			out[y * GRID + x] = Math.hypot(
				at(1, 0) - at(-1, 0),
				at(0, 1) - at(0, -1)
			);
		}
	}
	return out;
}

import { emptyImage, type RgbaImage } from "./image";
import type {
	ScColor,
	ScFile,
	ScMatrix,
	ScMovieClip,
	ScShape,
	ScVertex,
} from "./sc2";

/**
 * Renders frame 0 of an exported display object of an .sc file: movie clips
 * are walked with their matrices and colour transforms, shapes are textured
 * triangle strips. The output is drawn at the atlas' own pixel density, so a
 * sprite is never upscaled.
 */

const IDENTITY: ScMatrix = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
const PLAIN: ScColor = { add: [0, 0, 0], alpha: 255, mul: [255, 255, 255] };
const MAX_DEPTH = 32;
const MAX_SIDE = 4096;
/** Tolerance for pixels on a shared triangle edge. */
const EDGE = -1e-6;

export const multiply = (p: ScMatrix, m: ScMatrix): ScMatrix => ({
	a: p.a * m.a + p.c * m.b,
	b: p.b * m.a + p.d * m.b,
	c: p.a * m.c + p.c * m.d,
	d: p.b * m.c + p.d * m.d,
	tx: p.a * m.tx + p.c * m.ty + p.tx,
	ty: p.b * m.tx + p.d * m.ty + p.ty,
});

const combine = (outer: ScColor, inner: ScColor): ScColor => ({
	add: [0, 1, 2].map((i) =>
		Math.min(
			255,
			((outer.mul[i] as number) * (inner.add[i] as number)) / 255 +
				(outer.add[i] as number)
		)
	) as ScColor["add"],
	alpha: (outer.alpha * inner.alpha) / 255,
	mul: [0, 1, 2].map(
		(i) => ((outer.mul[i] as number) * (inner.mul[i] as number)) / 255
	) as ScColor["mul"],
});

/** One textured triangle in object space, before scaling to pixels. */
export interface Triangle {
	color: ScColor;
	points: [ScVertex, ScVertex, ScVertex];
	texture: number;
}

/** Triangles of one shape's strips, moved by `matrix`. */
function shapeTriangles(
	shape: ScShape,
	matrix: ScMatrix,
	color: ScColor,
	out: Triangle[]
): void {
	for (const command of shape.commands) {
		const points = command.points.map((p) => ({
			u: p.u,
			v: p.v,
			x: matrix.a * p.x + matrix.c * p.y + matrix.tx,
			y: matrix.b * p.x + matrix.d * p.y + matrix.ty,
		}));
		for (let i = 0; i + 2 < points.length; i += 1) {
			out.push({
				color,
				points: [
					points[i] as ScVertex,
					points[i + 1] as ScVertex,
					points[i + 2] as ScVertex,
				],
				texture: command.texture,
			});
		}
	}
}

/** Children of frame 0 of a clip with their local matrix and tint. */
function frameChildren(
	sc: ScFile,
	clip: ScMovieClip
): { child: number; local: ScMatrix; tint: ScColor }[] {
	const bank = sc.banks[clip.bank];
	const out: { child: number; local: ScMatrix; tint: ScColor }[] = [];
	for (const element of clip.frames[0]?.elements ?? []) {
		const child = clip.childIds[element.child];
		const local =
			element.matrix === undefined
				? IDENTITY
				: (bank?.matrices[element.matrix] ?? IDENTITY);
		const tint =
			element.color === undefined
				? PLAIN
				: (bank?.colors[element.color] ?? PLAIN);
		if (child !== undefined && tint.alpha > 0) {
			out.push({ child, local, tint });
		}
	}
	return out;
}

/** Every triangle of frame 0 of `id`, in drawing order. */
export function collectTriangles(sc: ScFile, id: number): Triangle[] {
	const out: Triangle[] = [];
	const walk = (
		objectId: number,
		matrix: ScMatrix,
		color: ScColor,
		depth: number
	): void => {
		if (depth > MAX_DEPTH) {
			throw new Error(`display object ${id} nests deeper than ${MAX_DEPTH}`);
		}
		const shape = sc.shapes.get(objectId);
		if (shape) {
			shapeTriangles(shape, matrix, color, out);
			return;
		}
		const clip = sc.movieClips.get(objectId);
		/* Text fields and other objects carry no texture art. */
		for (const { child, local, tint } of clip ? frameChildren(sc, clip) : []) {
			walk(child, multiply(matrix, local), combine(color, tint), depth + 1);
		}
	};
	walk(id, IDENTITY, PLAIN, 0);
	return out;
}

const area = (a: ScVertex, b: ScVertex, c: ScVertex, s: "uv" | "xy") =>
	s === "xy"
		? Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)) / 2
		: Math.abs((b.u - a.u) * (c.v - a.v) - (c.u - a.u) * (b.v - a.v)) / 2;

/** Output pixels per object unit that keeps the atlas' own density. */
export function nativeScale(
	triangles: Triangle[],
	textures: RgbaImage[]
): number {
	let best = 0;
	for (const { points, texture } of triangles) {
		const image = textures[texture];
		const xy = area(...points, "xy");
		if (!image || xy < 1) {
			continue;
		}
		const uv = area(...points, "uv") * image.width * image.height;
		best = Math.max(best, Math.sqrt(uv / xy));
	}
	return best || 1;
}

function sample(
	image: RgbaImage,
	u: number,
	v: number,
	out: Float32Array
): void {
	const x = Math.min(Math.max(u * image.width - 0.5, 0), image.width - 1);
	const y = Math.min(Math.max(v * image.height - 0.5, 0), image.height - 1);
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const x1 = Math.min(x0 + 1, image.width - 1);
	const y1 = Math.min(y0 + 1, image.height - 1);
	const fx = x - x0;
	const fy = y - y0;
	out.fill(0);
	const corners: [number, number, number][] = [
		[x0, y0, (1 - fx) * (1 - fy)],
		[x1, y0, fx * (1 - fy)],
		[x0, y1, (1 - fx) * fy],
		[x1, y1, fx * fy],
	];
	for (const [cx, cy, weight] of corners) {
		const at = (cy * image.width + cx) * 4;
		const alpha = ((image.data[at + 3] as number) / 255) * weight;
		out[0] = (out[0] as number) + (image.data[at] as number) * alpha;
		out[1] = (out[1] as number) + (image.data[at + 1] as number) * alpha;
		out[2] = (out[2] as number) + (image.data[at + 2] as number) * alpha;
		out[3] = (out[3] as number) + alpha;
	}
}

interface Bounds {
	maxX: number;
	maxY: number;
	minX: number;
	minY: number;
}

function boundsOf(triangles: Triangle[]): Bounds | undefined {
	const xs = triangles.flatMap(({ points }) => points.map((p) => p.x));
	const ys = triangles.flatMap(({ points }) => points.map((p) => p.y));
	if (xs.length === 0) {
		return;
	}
	return {
		maxX: Math.max(...xs),
		maxY: Math.max(...ys),
		minX: Math.min(...xs),
		minY: Math.min(...ys),
	};
}

/** Premultiplied float canvas, composited "source over". */
interface Canvas {
	data: Float32Array;
	height: number;
	texel: Float32Array;
	width: number;
}

/** Blends one sampled texel, tinted by `color`, into pixel `at`. */
function blend(canvas: Canvas, at: number, color: ScColor): void {
	const { data, texel } = canvas;
	const alpha = (texel[3] as number) * (color.alpha / 255);
	if (alpha <= 0) {
		return;
	}
	const keep = 1 - alpha;
	for (let ch = 0; ch < 3; ch += 1) {
		const straight =
			((texel[ch] as number) / (texel[3] as number)) *
				((color.mul[ch] as number) / 255) +
			(color.add[ch] as number);
		data[at + ch] =
			Math.min(255, straight) * alpha + (data[at + ch] as number) * keep;
	}
	data[at + 3] = alpha + (data[at + 3] as number) * keep;
}

/** Fills one triangle (pixel coordinates) with its texture. */
function drawTriangle(
	canvas: Canvas,
	[a, b, c]: [ScVertex, ScVertex, ScVertex],
	image: RgbaImage,
	color: ScColor
): void {
	const det = (b.y - c.y) * (a.x - c.x) + (c.x - b.x) * (a.y - c.y);
	if (Math.abs(det) < 1e-9) {
		return;
	}
	const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x)));
	const x1 = Math.min(canvas.width - 1, Math.ceil(Math.max(a.x, b.x, c.x)));
	const y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y)));
	const y1 = Math.min(canvas.height - 1, Math.ceil(Math.max(a.y, b.y, c.y)));
	for (let py = y0; py <= y1; py += 1) {
		for (let px = x0; px <= x1; px += 1) {
			const sx = px + 0.5;
			const sy = py + 0.5;
			const wa = ((b.y - c.y) * (sx - c.x) + (c.x - b.x) * (sy - c.y)) / det;
			const wb = ((c.y - a.y) * (sx - c.x) + (a.x - c.x) * (sy - c.y)) / det;
			const wc = 1 - wa - wb;
			if (Math.min(wa, wb, wc) < EDGE) {
				continue;
			}
			sample(
				image,
				wa * a.u + wb * b.u + wc * c.u,
				wa * a.v + wb * b.v + wc * c.v,
				canvas.texel
			);
			blend(canvas, (py * canvas.width + px) * 4, color);
		}
	}
}

function unpremultiply(canvas: Canvas): RgbaImage {
	const out = emptyImage(canvas.width, canvas.height);
	for (let i = 0; i < canvas.width * canvas.height; i += 1) {
		const alpha = canvas.data[i * 4 + 3] as number;
		if (alpha <= 0) {
			continue;
		}
		for (let ch = 0; ch < 3; ch += 1) {
			out.data[i * 4 + ch] = Math.round(
				(canvas.data[i * 4 + ch] as number) / alpha
			);
		}
		out.data[i * 4 + 3] = Math.round(Math.min(1, alpha) * 255);
	}
	return out;
}

/**
 * Draws the triangles into a new image. `scale` is output pixels per object
 * unit; the image is cropped to the triangles' bounds.
 */
export function rasterize(
	triangles: Triangle[],
	textures: RgbaImage[],
	scale: number
): RgbaImage {
	const bounds = boundsOf(triangles);
	if (!bounds) {
		return emptyImage(0, 0);
	}
	const { maxX, maxY, minX, minY } = bounds;
	const fit = Math.min(scale, MAX_SIDE / Math.max(maxX - minX, maxY - minY));
	const width = Math.max(1, Math.ceil((maxX - minX) * fit));
	const height = Math.max(1, Math.ceil((maxY - minY) * fit));
	const canvas: Canvas = {
		data: new Float32Array(width * height * 4),
		height,
		texel: new Float32Array(4),
		width,
	};
	for (const { color, points, texture } of triangles) {
		const image = textures[texture];
		if (image) {
			const placed = points.map((p) => ({
				u: p.u,
				v: p.v,
				x: (p.x - minX) * fit,
				y: (p.y - minY) * fit,
			})) as [ScVertex, ScVertex, ScVertex];
			drawTriangle(canvas, placed, image, color);
		}
	}
	return unpremultiply(canvas);
}

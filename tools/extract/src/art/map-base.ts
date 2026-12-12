import { looseTiles } from "../import/loose-ground";
import { type MapBin, tileBlocked, tileEdge, tilePassage } from "../map-bin";
import { zonePlacements } from "../map-zones";
import { emptyImage, type RgbaImage } from "./image";

/**
 * Top-down map base of one area, drawn from the game's tile grid (the APK has
 * no top-down map picture). Walkable ground gets smooth contours, a darker
 * rim and a drop shadow; connector tiles get their own colour. Blocked tiles
 * stay transparent, and so does loose ground (../import/loose-ground.ts), the
 * same tiles the import leaves out of the map's ground. Pixel (0, 0) is the
 * top left corner of tile (0, 0).
 */

export const MAP_PIXELS_PER_TILE = 16;

export interface MapPalette {
	edge: string;
	ground: string;
	passage: string;
	shade: string;
}

type Rgb = [number, number, number];

const DEFAULT_GROUND: Rgb = [143, 179, 121];
const WATER: Rgb = [74, 163, 223];
/** Drop shadow offset in tiles, and its strength. */
const SHADOW_TILES = 0.45;
const SHADOW_ALPHA = 0.55;

const hex = (rgb: Rgb): string =>
	`#${rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb =>
	[0, 1, 2].map(
		(i) => (a[i] as number) * (1 - t) + (b[i] as number) * t
	) as Rgb;
const darken = (rgb: Rgb, amount: number): Rgb => mix(rgb, [0, 0, 0], amount);

function hsl([r, g, b]: Rgb): [number, number, number] {
	const max = Math.max(r, g, b) / 255;
	const min = Math.min(r, g, b) / 255;
	const light = (max + min) / 2;
	if (max === min) {
		return [0, 0, light];
	}
	const d = max - min;
	const sat = light > 0.5 ? d / (2 - max - min) : d / (max + min);
	const [rn, gn, bn] = [r / 255, g / 255, b / 255];
	let hue: number;
	if (max === rn) {
		hue = (gn - bn) / d + (gn < bn ? 6 : 0);
	} else if (max === gn) {
		hue = (bn - rn) / d + 2;
	} else {
		hue = (rn - gn) / d + 4;
	}
	return [hue * 60, sat, light];
}

/** Weighted mean colour of the most common saturated hue (20 degree buckets). */
function dominantColor(art: RgbaImage, fromRow: number): Rgb | undefined {
	const buckets = new Map<number, { rgb: Rgb; weight: number }>();
	for (let at = fromRow * art.width * 4; at < art.data.length; at += 4) {
		const rgb: Rgb = [
			art.data[at] ?? 0,
			art.data[at + 1] ?? 0,
			art.data[at + 2] ?? 0,
		];
		const [hue, sat, light] = hsl(rgb);
		if (sat < 0.2 || light < 0.15 || light > 0.9) {
			continue;
		}
		const key = Math.floor(hue / 20);
		const bucket = buckets.get(key) ?? { rgb: [0, 0, 0], weight: 0 };
		bucket.rgb = mix(bucket.rgb, rgb, sat / (bucket.weight + sat));
		bucket.weight += sat;
		buckets.set(key, bucket);
	}
	const [top] = [...buckets.values()].sort((x, y) => y.weight - x.weight);
	return top?.rgb;
}

/**
 * Ground colour of an area from a small copy of its own scenic art: the
 * most common saturated hue in the lower two thirds (where the ground is),
 * lifted to a readable lightness.
 */
export function paletteFrom(art: RgbaImage | undefined): MapPalette {
	const found =
		art && art.width > 0
			? dominantColor(art, Math.floor(art.height / 3))
			: undefined;
	let ground = DEFAULT_GROUND;
	if (found) {
		const [, , light] = hsl(found);
		ground = light < 0.5 ? mix(found, [255, 255, 255], 0.5 - light) : found;
	}
	return {
		edge: hex(darken(ground, 0.28)),
		ground: hex(ground),
		passage: hex(mix(ground, WATER, 0.65)),
		shade: hex(darken(ground, 0.7)),
	};
}

const rgbOf = (color: string): Rgb => [
	Number.parseInt(color.slice(1, 3), 16),
	Number.parseInt(color.slice(3, 5), 16),
	Number.parseInt(color.slice(5, 7), 16),
];

const smoothstep = (a: number, b: number, x: number): number => {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
	return t * t * (3 - 2 * t);
};

/** Bilinear value of a 0/1 tile field at a point in tile units. */
function field(
	values: Float32Array,
	width: number,
	height: number,
	tx: number,
	ty: number
): number {
	const x = tx - 0.5;
	const y = ty - 0.5;
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const fx = x - x0;
	const fy = y - y0;
	const at = (cx: number, cy: number) =>
		cx < 0 || cy < 0 || cx >= width || cy >= height
			? 0
			: (values[cy * width + cx] as number);
	return (
		at(x0, y0) * (1 - fx) * (1 - fy) +
		at(x0 + 1, y0) * fx * (1 - fy) +
		at(x0, y0 + 1) * (1 - fx) * fy +
		at(x0 + 1, y0 + 1) * fx * fy
	);
}

/**
 * Marks, for one row of pixels, the tile columns with walkable ground in any
 * tile row its ground and shadow fields read. Slot c + 1 is column c, so the
 * column left of the map (-1) and the one right of it stay 0.
 */
function markGroundColumns(
	walk: Float32Array,
	width: number,
	height: number,
	rows: readonly number[],
	into: Uint8Array
): void {
	into.fill(0);
	for (const row of rows) {
		if (row < 0 || row >= height) {
			continue;
		}
		for (let x = 0; x < width; x += 1) {
			if (walk[row * width + x] !== 0) {
				into[x + 1] = 1;
			}
		}
	}
}

/** 0/1 tile fields of walkable ground, passages and rims, loose ground left out. */
function groundFields(map: MapBin): {
	passage: Float32Array;
	rim: Float32Array;
	walk: Float32Array;
} {
	const tiles = map.width * map.height;
	const walk = new Float32Array(tiles);
	const passage = new Float32Array(tiles);
	const rim = new Float32Array(tiles);
	for (let i = 0; i < tiles; i += 1) {
		const isPassage = tilePassage(map, i);
		walk[i] = isPassage || !tileBlocked(map, i) ? 1 : 0;
		passage[i] = isPassage ? 1 : 0;
		rim[i] = tileEdge(map, i) ? 1 : 0;
	}
	const loose = looseTiles(
		Uint8Array.from(walk, (value) => value),
		{ ...map, zones: zonePlacements(map) }
	);
	loose?.forEach((isLoose, i) => {
		if (isLoose) {
			walk[i] = 0;
			passage[i] = 0;
			rim[i] = 0;
		}
	});
	return { passage, rim, walk };
}

export function renderMapBase(map: MapBin, palette: MapPalette): RgbaImage {
	const { passage, rim, walk } = groundFields(map);
	const P = MAP_PIXELS_PER_TILE;
	const image = emptyImage(map.width * P, map.height * P);
	const ground = rgbOf(palette.ground);
	const edge = rgbOf(palette.edge);
	const water = rgbOf(palette.passage);
	const shade = rgbOf(palette.shade);
	/*
	 * A pixel's ground and shadow fields read 2 by 2 tiles each (see field).
	 * When none of those tiles is walkable both fields are exactly 0 and the
	 * pixel stays transparent, so it is skipped before any of the maths. The
	 * rows and column use the same sums as field, so the output is byte for
	 * byte the same.
	 */
	const columns = new Uint8Array(map.width + 2);
	let markedRows = "";
	for (let py = 0; py < image.height; py += 1) {
		const ty = (py + 0.5) / P;
		const coverRow = Math.floor(ty - 0.5);
		const shadowRow = Math.floor(ty - SHADOW_TILES - 0.5);
		if (markedRows !== `${coverRow} ${shadowRow}`) {
			markedRows = `${coverRow} ${shadowRow}`;
			markGroundColumns(
				walk,
				map.width,
				map.height,
				[coverRow, coverRow + 1, shadowRow, shadowRow + 1],
				columns
			);
		}
		for (let px = 0; px < image.width; px += 1) {
			const tx = (px + 0.5) / P;
			const column = Math.floor(tx - 0.5);
			if (columns[column + 1] === 0 && columns[column + 2] === 0) {
				continue;
			}
			const cover = field(walk, map.width, map.height, tx, ty);
			const alpha = smoothstep(0.4, 0.6, cover);
			const shadow =
				SHADOW_ALPHA *
				smoothstep(
					0.4,
					0.6,
					field(walk, map.width, map.height, tx, ty - SHADOW_TILES)
				);
			if (alpha <= 0 && shadow <= 0) {
				continue;
			}
			const inner = smoothstep(0.55, 0.75, cover);
			const rimShade = 0.35 * field(rim, map.width, map.height, tx, ty);
			let color = mix(edge, ground, inner * (1 - rimShade));
			color = mix(
				color,
				water,
				smoothstep(0.35, 0.65, field(passage, map.width, map.height, tx, ty))
			);
			/* Ground over its own shadow, both straight alpha. */
			const outAlpha = alpha + shadow * (1 - alpha);
			const rgb = mix(shade, color, alpha / outAlpha);
			const at = (py * image.width + px) * 4;
			image.data[at] = Math.round(rgb[0]);
			image.data[at + 1] = Math.round(rgb[1]);
			image.data[at + 2] = Math.round(rgb[2]);
			image.data[at + 3] = Math.round(outAlpha * 255);
		}
	}
	return image;
}

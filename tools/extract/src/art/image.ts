/** Straight (not premultiplied) RGBA8 pixels, row major, top row first. */
export interface RgbaImage {
	data: Uint8Array;
	height: number;
	width: number;
}

export const emptyImage = (width: number, height: number): RgbaImage => ({
	data: new Uint8Array(width * height * 4),
	height,
	width,
});

/** Smallest box holding every pixel with alpha above `threshold`. */
export function opaqueBounds(
	image: RgbaImage,
	threshold = 0
): { height: number; left: number; top: number; width: number } | undefined {
	let left = image.width;
	let top = image.height;
	let right = -1;
	let bottom = -1;
	for (let y = 0; y < image.height; y += 1) {
		for (let x = 0; x < image.width; x += 1) {
			if ((image.data[(y * image.width + x) * 4 + 3] as number) > threshold) {
				left = Math.min(left, x);
				right = Math.max(right, x);
				top = Math.min(top, y);
				bottom = Math.max(bottom, y);
			}
		}
	}
	if (right < 0) {
		return;
	}
	return { height: bottom - top + 1, left, top, width: right - left + 1 };
}

/** Copy of a rectangle of the image. */
export function cropImage(
	image: RgbaImage,
	box: { height: number; left: number; top: number; width: number }
): RgbaImage {
	const out = emptyImage(box.width, box.height);
	for (let y = 0; y < box.height; y += 1) {
		const from = ((box.top + y) * image.width + box.left) * 4;
		out.data.set(
			image.data.subarray(from, from + box.width * 4),
			y * box.width * 4
		);
	}
	return out;
}

/** The image centred on a transparent square canvas. */
export function padToSquare(image: RgbaImage): RgbaImage {
	const side = Math.max(image.width, image.height);
	const out = emptyImage(side, side);
	const left = Math.floor((side - image.width) / 2);
	const top = Math.floor((side - image.height) / 2);
	for (let y = 0; y < image.height; y += 1) {
		out.data.set(
			image.data.subarray(y * image.width * 4, (y + 1) * image.width * 4),
			((top + y) * side + left) * 4
		);
	}
	return out;
}

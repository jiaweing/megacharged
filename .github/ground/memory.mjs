// Memory of making the map outlines (apps/web/src/lib/map/ground-encode.ts),
// run in a container by .github/workflows/ground-memory.yml. One line of JSON.
//   node memory.mjs one <variant>   the largest map once, at its own size
//   node memory.mjs all <variant>   every map in every size, asked for together
import { readdirSync, readFileSync } from "node:fs";
import sharp from "sharp";

const [, , mode, variant] = process.argv;
const CGROUP = "/sys/fs/cgroup/";
const mb = (bytes) => Math.round(bytes / 1_048_576);
const anon = () =>
	Number(/^anon (\d+)/m.exec(readFileSync(`${CGROUP}memory.stat`, "utf8"))[1]);

const lossless = { lossless: true };
const M = 1_000_000;
/** Largest map that is still made into an outline at its own size, in pixels; larger art is sent as it is. */
const VARIANTS = {
	now: { most: Number.POSITIVE_INFINITY, webp: lossless },
	most4m: { most: 4 * M, webp: lossless },
	most2m: { most: 2 * M, webp: lossless },
	none: { most: 0, webp: lossless },
};
const chosen = VARIANTS[variant];
if (chosen.threads) {
	sharp.concurrency(chosen.threads);
}
if (chosen.cache === false) {
	sharp.cache(false);
}

async function encode(art, width) {
	if (width === undefined) {
		const { height: tall, width: broad } = await sharp(art).metadata();
		if (tall * broad > chosen.most) {
			return art;
		}
	}
	const sized = sharp(art).resize({ width, withoutEnlargement: true }).ensureAlpha();
	if (chosen.onepass) {
		return sized.linear([0, 0, 0, 1], [0, 0, 0, 0]).webp(chosen.webp).toBuffer();
	}
	const { data, info } = await sized
		.extractChannel(3)
		.raw()
		.toBuffer({ resolveWithObject: true });
	const { height, width: wide } = info;
	const joined = sharp({
		create: { background: "#000", channels: 3, height, width: wide },
	}).joinChannel(data, { raw: { channels: 1, height, width: wide } });
	return (
		chosen.png ? joined.png({ compressionLevel: 6 }) : joined.webp(chosen.webp)
	).toBuffer();
}

const alphaOf = (bytes) =>
	sharp(bytes).ensureAlpha().extractChannel(3).raw().toBuffer();

const arts = readdirSync("art").map((file) => ({ bytes: readFileSync(`art/${file}`), file }));
// The rest of the web server holds about this much more than a bare Node.
const rest = mode === "all" ? Buffer.alloc(64 * 1_048_576, 1) : Buffer.alloc(0);
const before = anon();
let peak = before;
const timer = setInterval(() => {
	peak = Math.max(peak, anon());
}, 5);

const jobs =
	mode === "one"
		? [[arts.find(({ file }) => file.startsWith("sanctum-gardens.")).bytes, undefined]]
		: arts.flatMap(({ bytes }) => [undefined, 768, 384].map((width) => [bytes, width]));
const start = performance.now();
let last = Promise.resolve();
let slowest = 0;
const made = await Promise.all(
	jobs.map(([art, width]) => {
		last = last.then(async () => {
			const from = performance.now();
			const outline = await encode(art, width);
			slowest = Math.max(slowest, performance.now() - from);
			return outline;
		});
		return last;
	})
);
const ms = Math.round(performance.now() - start);
clearInterval(timer);
const result = {
	mode,
	variant,
	sharpThreads: sharp.concurrency(),
	beforeMb: mb(before),
	anonPeakMb: mb(peak),
	cgroupPeakMb: mb(Number(readFileSync(`${CGROUP}memory.peak`, "utf8"))),
	afterMb: mb(anon()),
	restMb: mb(rest.length),
	ms,
	slowestMs: Math.round(slowest),
	fullKb: Math.round(made.filter((_, i) => jobs[i][1] === undefined).reduce((sum, one) => sum + one.length, 0) / 1024),
	kb: Math.round(made.reduce((sum, one) => sum + one.length, 0) / 1024),
};
if (mode === "one") {
	result.sameAlpha = (await alphaOf(made[0])).equals(await alphaOf(jobs[0][0]));
}
console.log(JSON.stringify(result));

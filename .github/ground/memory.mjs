// Memory of making the map outlines (apps/web/src/lib/map/ground-encode.ts),
// run in a container by .github/workflows/ground-memory.yml: every map in
// every width, all asked for together. Fails when they take more than the web
// server has to spare of its 512 MB (issue 47).
import { readdirSync, readFileSync } from "node:fs";

import { groundOutline } from "./ground-encode.ts";

/** GROUND_WIDTHS of apps/web/src/lib/map/ground-src.ts. */
const WIDTHS = [384, 768];
/** The server itself holds up to about 200 MB. */
const MOST_MB = 160;

const mb = (bytes) => Math.round(bytes / 1_048_576);
/** Memory of this container, without files the system may drop. */
const used = () =>
	Number(
		/^anon (\d+)/m.exec(readFileSync("/sys/fs/cgroup/memory.stat", "utf8"))[1]
	);

const arts = readdirSync("art").map((file) =>
	Uint8Array.from(readFileSync(`art/${file}`))
);
const before = used();
let peak = before;
const timer = setInterval(() => {
	peak = Math.max(peak, used());
}, 5);
const start = performance.now();
const outlines = await Promise.all(
	arts.flatMap((art) => WIDTHS.map((width) => groundOutline(art, width)))
);
clearInterval(timer);

const took = mb(peak - before);
console.log(
	`${outlines.length} outlines of ${arts.length} maps in ${Math.round(performance.now() - start)} ms: ${took} MB at most, ${mb(used() - before)} MB after`
);
if (arts.length === 0 || took > MOST_MB) {
	console.error(`expected some maps and at most ${MOST_MB} MB`);
	process.exit(1);
}

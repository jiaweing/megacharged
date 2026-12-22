// Median time to the first byte of each API route and page, one call at a time
// over one warm connection. The plain "/" route is the network's own share.
const API = "https://mocodb-api.titan.tf";
const SITE = "https://mc.jiaweing.com";
const RUNS = 9;
const paths = [
	`${API}/`,
	`${API}/api/status`,
	`${API}/api/versions`,
	`${API}/api/sitemap`,
	`${API}/api/art/ui`,
	`${API}/api/entities/boss`,
	`${API}/api/entities/area`,
	`${API}/api/entities/outfit`,
	`${API}/api/entities/questline`,
	`${API}/api/entities/campaign`,
	`${API}/api/entities/boss/chaos-smasher`,
	`${API}/api/entities/area/overgrown-ruins`,
	`${API}/api/entities/world/dragonling`,
	`${API}/api/entities/boss/chaos-smasher/history`,
	`${API}/api/markers/area/overgrown-ruins`,
	`${API}/api/spawns/boss/chaos-smasher`,
	`${API}/api/quests`,
	`${API}/api/daily-jobs`,
	`${API}/api/targets`,
	`${API}/api/diff/14.4.0`,
	`${API}/api/search?q=chaos`,
	`${API}/api/art/map/area/overgrown-ruins.webp`,
	`${API}/api/maps/area/overgrown-ruins.png`,
	`${SITE}/robots.txt`,
	`${SITE}/`,
	`${SITE}/?a=overgrown-ruins`,
	`${SITE}/db`,
	`${SITE}/db/outfits`,
	`${SITE}/db/bosses/chaos-smasher`,
	`${SITE}/patches/14.4.0`,
	`${SITE}/api/map/markers?area=campaign:campaign-1`,
];
console.log(
	"ROW | Route | Median first byte | Fastest | Slowest | Body | Status | Edge cache |"
);
console.log("ROW |---|---|---|---|---|---|---|");
for (const url of paths) {
	const times = [];
	let size = 0;
	let status = 0;
	let edge = "";
	for (let i = 0; i < RUNS; i += 1) {
		const from = performance.now();
		// biome-ignore lint/performance/noAwaitInLoops: one at a time, or the runs would slow each other
		const answer = await fetch(url, {
			signal: AbortSignal.timeout(30_000),
		}).catch(() => undefined);
		const ms = performance.now() - from;
		if (!answer) {
			continue;
		}
		times.push(ms);
		({ status } = answer);
		edge = answer.headers.get("cf-cache-status") ?? "";
		size = (await answer.arrayBuffer()).byteLength;
	}
	times.sort((a, b) => a - b);
	const ms = (value) => `${Math.round(value ?? 0)} ms`;
	const path = url.replace(API, "api:").replace(SITE, "site:");
	console.log(
		`ROW | ${path} | ${ms(times[Math.floor((times.length - 1) / 2)])} | ${ms(times[0])} | ${ms(times.at(-1))} | ${Math.round(size / 1024)} KB | ${status} | ${edge} |`
	);
}

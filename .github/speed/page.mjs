// Median Lighthouse numbers and the slowest tap of one page of the live site.
import { appendFileSync } from "node:fs";

// biome-ignore lint/correctness/noUndeclaredDependencies: the speed workflow installs it next to this file
import lighthouse from "lighthouse";
// biome-ignore lint/correctness/noUndeclaredDependencies: the speed workflow installs it next to this file
import puppeteer from "puppeteer-core";

const ORIGIN = "https://mc.jiaweing.com";
const page = process.env.PAGE ?? "/";
const runs = Math.min(Number(process.env.RUNS) || 5, 9);
const CHROME = process.env.CHROME_PATH ?? "/usr/bin/google-chrome";

const median = (values) => {
	const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
	return sorted[Math.floor((sorted.length - 1) / 2)];
};

const launch = () =>
	puppeteer.launch({
		args: ["--no-sandbox", "--disable-dev-shm-usage"],
		executablePath: CHROME,
		headless: true,
	});

// "simulate" loads the page at full speed and works out a slow phone's numbers;
// "devtools" really slows the network and the processor down and times the page.
async function audit(throttlingMethod = "simulate") {
	const browser = await launch();
	try {
		const { lhr } = await lighthouse(ORIGIN + page, {
			logLevel: "error",
			onlyCategories: ["performance"],
			output: "json",
			port: Number(new URL(browser.wsEndpoint()).port),
			throttlingMethod,
		});
		const items = lhr.audits["resource-summary"]?.details?.items ?? [];
		const size = (type) => {
			const row = items.find((item) => item.resourceType === type);
			return { kb: (row?.transferSize ?? 0) / 1024, n: row?.requestCount ?? 0 };
		};
		const requests = lhr.audits["network-requests"]?.details?.items ?? [];
		return {
			big: [...requests]
				.sort((a, b) => b.transferSize - a.transferSize)
				.slice(0, 14)
				.map(
					(r) => `${Math.round(r.transferSize / 1024)}KB ${r.url.slice(0, 130)}`
				),
			bootup: (lhr.audits["bootup-time"]?.details?.items ?? [])
				.slice(0, 6)
				.map(
					(r) =>
						`${Math.round(r.total)}ms script=${Math.round(r.scripting)} ${r.url.slice(-60)}`
				),
			cls: lhr.audits["cumulative-layout-shift"].numericValue,
			doc: size("document").kb,
			fcp: lhr.audits["first-contentful-paint"].numericValue,
			images: size("image").kb,
			imagesN: size("image").n,
			js: size("script").kb,
			lcp: lhr.audits["largest-contentful-paint"].numericValue,
			lcpNode: JSON.stringify(
				lhr.audits["lcp-breakdown-insight"]?.details?.items ??
					lhr.audits["largest-contentful-paint-element"]?.details?.items ??
					[]
			).slice(0, 1500),
			score: (lhr.categories.performance.score ?? 0) * 100,
			tbt: lhr.audits["total-blocking-time"].numericValue,
			total: size("total").kb,
			ttfb: lhr.audits["server-response-time"].numericValue,
			work: (lhr.audits["mainthread-work-breakdown"]?.details?.items ?? [])
				.slice(0, 6)
				.map((r) => `${r.groupLabel} ${Math.round(r.duration)}ms`),
		};
	} finally {
		await browser.close();
	}
}

// What moved while the page loaded, from the last tap run.
let shifts = [];

// INP: taps what a reader taps, on a 4x slower CPU, and keeps the slowest answer.
async function taps() {
	const browser = await launch();
	try {
		const tab = await browser.newPage();
		await tab.emulate({
			userAgent:
				"Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36",
			viewport: {
				deviceScaleFactor: 1.75,
				hasTouch: true,
				height: 823,
				isMobile: true,
				width: 412,
			},
		});
		await tab.emulateCPUThrottling(4);
		await tab.evaluateOnNewDocument(() => {
			window.__taps = [];
			window.__shifts = [];
			const at = (r) => [r.x, r.y, r.width, r.height].map(Math.round).join(",");
			new PerformanceObserver((list) => {
				for (const e of list.getEntries()) {
					window.__shifts.push(
						`${e.value.toFixed(4)} at ${Math.round(e.startTime)}ms ${e.sources
							.map(({ currentRect, node, previousRect }) => {
								const el = node?.nodeType === 1 ? node : node?.parentElement;
								const name = el?.getAttribute("class")?.slice(0, 50) ?? "";
								return `[${el?.tagName} ${name}: ${at(previousRect)} to ${at(currentRect)}]`;
							})
							.join(" ")}`
					);
				}
			}).observe({ buffered: true, type: "layout-shift" });
			new PerformanceObserver((list) => {
				for (const e of list.getEntries()) {
					if (e.interactionId) {
						window.__taps.push({
							delay: e.processingStart - e.startTime,
							ms: e.duration,
							name: e.name,
							run: e.processingEnd - e.processingStart,
						});
					}
				}
			}).observe({ buffered: true, durationThreshold: 16, type: "event" });
		});
		await tab.goto(ORIGIN + page, { timeout: 60_000, waitUntil: "load" });
		await new Promise((r) => setTimeout(r, 6000));
		shifts = await tab.evaluate(() => window.__shifts);
		const seen = [];
		const tapped = new Set();
		for (let i = 0; i < 12; i += 1) {
			// The next button on screen that was not tapped yet; links stay out, they leave the page.
			// biome-ignore lint/performance/noAwaitInLoops: one at a time, or the runs would slow each other
			const spot = await tab.evaluate(
				(done) => {
					for (const el of document.querySelectorAll(
						"button, [role=tab], [role=switch]"
					)) {
						const name = (el.getAttribute("aria-label") || el.textContent || "")
							.trim()
							.slice(0, 40);
						const box = el.getBoundingClientRect();
						const x = box.x + box.width / 2;
						const y = box.y + box.height / 2;
						if (
							!name ||
							done.includes(name) ||
							box.width < 8 ||
							x < 0 ||
							y < 0 ||
							x > innerWidth ||
							y > innerHeight
						) {
							continue;
						}
						const top = document.elementFromPoint(x, y);
						if (top && (el === top || el.contains(top))) {
							return { name, x, y };
						}
					}
				},
				[...tapped]
			);
			if (!spot) {
				break;
			}
			tapped.add(spot.name);
			await tab.evaluate(() => {
				window.__taps.length = 0;
			});
			await tab.touchscreen.tap(spot.x, spot.y);
			await new Promise((r) => setTimeout(r, 1200));
			const events = await tab.evaluate(() => window.__taps).catch(() => []);
			const [worst] = events.sort((a, b) => b.ms - a.ms);
			seen.push({
				ms: worst?.ms ?? 0,
				on: spot.name,
				...(worst
					? { delay: Math.round(worst.delay), run: Math.round(worst.run) }
					: {}),
			});
		}
		return seen.sort((a, b) => b.ms - a.ms);
	} finally {
		await browser.close();
	}
}

const all = [];
for (let i = 0; i < runs; i += 1) {
	try {
		// biome-ignore lint/performance/noAwaitInLoops: one at a time, or the runs would slow each other
		all.push(await audit());
	} catch (error) {
		console.log(`run ${i + 1} failed: ${error}`);
	}
}
const timed = [];
for (let i = 0; i < 3; i += 1) {
	try {
		// biome-ignore lint/performance/noAwaitInLoops: one at a time, or the runs would slow each other
		timed.push(await audit("devtools"));
	} catch (error) {
		console.log(`timed run ${i + 1} failed: ${error}`);
	}
}
const inps = [];
let slowest = [];
for (let i = 0; i < 3; i += 1) {
	try {
		// biome-ignore lint/performance/noAwaitInLoops: one at a time, or the runs would slow each other
		const seen = await taps();
		inps.push(seen[0]?.ms ?? 0);
		slowest = seen.slice(0, 5);
	} catch (error) {
		console.log(`taps ${i + 1} failed: ${error}`);
	}
}
const m = (key) => median(all.map((run) => run[key]));
const s = (ms) => `${(ms / 1000).toFixed(2)} s`;
const row = `| ${page} | ${Math.round(m("score"))} | ${s(m("lcp"))} | ${s(m("fcp"))} | ${Math.round(m("tbt"))} ms | ${m("cls").toFixed(3)} | ${median(inps)} ms | ${Math.round(m("ttfb"))} ms | ${Math.round(m("doc"))} KB | ${Math.round(m("js"))} KB | ${Math.round(m("images"))} KB (${m("imagesN")}) | ${Math.round(m("total"))} KB | ${s(median(timed.map((run) => run.lcp)))} |`;
const head =
	"| Page | Score | LCP | FCP | TBT | CLS | Slowest tap | Server | HTML | JS | Images | All | LCP, timed |\n|---|---|---|---|---|---|---|---|---|---|---|---|---|---|";
console.log(`ROW ${row}`);
console.log(
	`SPREAD lcp ${all.map((run) => s(run.lcp)).join(", ")}; taps ${inps.join(", ")}`
);
const mid = all.toSorted((a, b) => a.lcp - b.lcp)[
	Math.floor((all.length - 1) / 2)
];
console.log(`LCP ${mid.lcpNode}`);
for (const run of timed) {
	console.log(
		`TIMED lcp ${s(run.lcp)} fcp ${s(run.fcp)} tbt ${Math.round(run.tbt)} ms ${run.lcpNode.slice(0, 420)}`
	);
}
for (const [name, list] of Object.entries({
	BIG: mid.big,
	BOOT: mid.bootup,
	SHIFT: shifts,
	TAP: slowest.map((t) => JSON.stringify(t)),
	WORK: mid.work,
})) {
	for (const line of list) {
		console.log(`${name} ${line}`);
	}
}
if (process.env.GITHUB_STEP_SUMMARY) {
	appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${head}\n${row}\n`);
}

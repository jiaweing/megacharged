// Opens pages of the live site at desktop and phone width, says what each
// shows and takes a picture of it.
//   PAGES  the addresses, with a space between them
//   FIND   words that each page must show; the picture is taken there
import { mkdirSync } from "node:fs";

// biome-ignore lint/correctness/noUndeclaredDependencies: the looks workflow installs it next to this file
import puppeteer from "puppeteer-core";

const ORIGIN = "https://mc.jiaweing.com";
const PAGES = (process.env.PAGES ?? "/").split(" ").filter(Boolean);
const FIND = process.env.FIND ?? "";
const SIZES = [
	{ height: 900, width: 1440 },
	{
		deviceScaleFactor: 2,
		hasTouch: true,
		height: 844,
		isMobile: true,
		width: 390,
	},
];

mkdirSync("shots", { recursive: true });
let failed = 0;
const say = (ok, what) => {
	failed += ok ? 0 : 1;
	console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
};

const browser = await puppeteer.launch({
	args: [
		"--no-sandbox",
		"--disable-dev-shm-usage",
		"--enable-unsafe-swiftshader",
	],
	executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome",
	headless: true,
});

async function look(path, size) {
	const name = `${path.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home"}-${size.width}`;
	const page = await browser.newPage();
	await page.setViewport(size);
	page.on("pageerror", (error) => say(false, `${name}: ${error.message}`));
	const answer = await page.goto(ORIGIN + path, {
		timeout: 60_000,
		waitUntil: "load",
	});
	say(answer?.ok() ?? false, `${name}: answered ${answer?.status()}`);
	if (FIND) {
		const there = await page
			.waitForFunction(
				(words) => {
					const own = [...document.querySelectorAll("body *")].filter(
						(element) =>
							element.checkVisibility() &&
							[...element.childNodes].some(
								(node) => node.nodeType === 3 && node.data.includes(words)
							)
					);
					own[0]?.scrollIntoView({ block: "center" });
					const section = own[0]?.closest("section") ?? own[0]?.parentElement;
					return section?.innerText;
				},
				{ timeout: 20_000 },
				FIND
			)
			.then((found) => found.jsonValue())
			.catch(() => undefined);
		say(there !== undefined, `${name}: "${FIND}" ${there ?? "is not there"}`);
	}
	// Pictures on the screen that are still to come after 20 s are named.
	const late = await page
		.waitForFunction(
			() =>
				[...document.images].every(
					(image) => image.complete || !image.checkVisibility()
				),
			{ timeout: 20_000 }
		)
		.then(() => [])
		.catch(() =>
			page.evaluate(() =>
				[...document.images]
					.filter((image) => !image.complete && image.checkVisibility())
					.map((image) => image.currentSrc || image.src)
			)
		);
	console.log(`     ${name}: late pictures ${late.length} ${late.slice(0, 5)}`);
	console.log(
		`     ${name}: ground ${await page.evaluate(() =>
			JSON.stringify(
				[...document.querySelectorAll(".moco-ground-art")].map((image) => {
					const box = image.getBoundingClientRect();
					return [
						image.currentSrc,
						image.complete,
						image.naturalWidth,
						Math.round(box.left),
						Math.round(box.top),
						Math.round(box.width),
						Math.round(box.height),
					];
				})
			)
		)}`
	);
	await new Promise((resolve) => setTimeout(resolve, 4000)); // the map draws
	const wide = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth
	);
	say(wide <= 0, `${name}: ${Math.max(0, wide)} px wider than the screen`);
	await page.screenshot({ path: `shots/${name}.png` });
	await page.close();
}

// One page at a time: Chrome stops the clock of a tab behind another one, so
// the word search of that tab would never look.
for (const path of PAGES) {
	for (const size of SIZES) {
		// biome-ignore lint/performance/noAwaitInLoops: only the tab in front runs
		await look(path, size);
	}
}
await browser.close();
process.exit(failed ? 1 : 0);

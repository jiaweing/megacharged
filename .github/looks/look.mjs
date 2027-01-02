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
	await new Promise((resolve) => setTimeout(resolve, 4000)); // the map's pictures
	const wide = await page.evaluate(
		() => document.documentElement.scrollWidth - window.innerWidth
	);
	say(wide <= 0, `${name}: ${Math.max(0, wide)} px wider than the screen`);
	await page.screenshot({ path: `shots/${name}.png` });
	await page.close();
}

for (const path of PAGES) {
	// biome-ignore lint/performance/noAwaitInLoops: one page after the other is easy on the site
	await Promise.all(SIZES.map((size) => look(path, size)));
}
await browser.close();
process.exit(failed ? 1 : 0);

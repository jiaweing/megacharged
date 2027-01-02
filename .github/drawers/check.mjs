// Pulls and swipes the live site's phone drawers with a finger and says what each did.
import { mkdirSync } from "node:fs";

// biome-ignore lint/correctness/noUndeclaredDependencies: the drawers workflow installs it next to this file
import puppeteer from "puppeteer-core";

const ORIGIN = "https://mc.jiaweing.com";
const THEME = process.env.THEME === "dark" ? "dark" : "light";
const PHONE = {
	deviceScaleFactor: 2,
	hasTouch: true,
	height: 844,
	isMobile: true,
	width: 390,
};
const SHEET = "[data-sheet-stop]";
const DRAWER = "[data-slot='drawer-content']";
const MIDDLE = 195;

mkdirSync("shots", { recursive: true });
let failed = 0;
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const say = (ok, what, more = "") => {
	failed += ok ? 0 : 1;
	console.log(`${ok ? "ok  " : "FAIL"} ${what} ${more}`);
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

async function open(path, viewport) {
	const page = await browser.newPage();
	await page.setViewport(viewport);
	await page.emulateMediaFeatures([
		{ name: "prefers-color-scheme", value: THEME },
	]);
	page.on("pageerror", (error) => say(false, "page error", error.message));
	await page.goto(ORIGIN + path, { timeout: 60_000, waitUntil: "load" });
	await wait(4000);
	return page;
}

const shot = async (page, name) => {
	await wait(700);
	await page.screenshot({ path: `shots/${name}-${THEME}.png` });
};

/** A finger from one place to another that stays on the screen. */
async function hold(page, [x1, y1], [x2, y2], ms = 500) {
	const steps = Math.max(4, Math.round(ms / 16));
	await page.touchscreen.touchStart(x1, y1);
	for (let step = 1; step <= steps; step += 1) {
		const part = step / steps;
		// biome-ignore lint/performance/noAwaitInLoops: a finger is at one place after the other
		await page.touchscreen.touchMove(
			x1 + (x2 - x1) * part,
			y1 + (y2 - y1) * part
		);
		await wait(16);
	}
}
/** The same, and then it lets go; `ms` short is a throw. */
async function drag(page, from, to, ms) {
	await hold(page, from, to, ms);
	await page.touchscreen.touchEnd();
	await wait(800);
}

const box = (page, selector) =>
	page.evaluate((query) => {
		const card = document.querySelector(query);
		if (!card) {
			return null;
		}
		const { bottom, height, top } = card.getBoundingClientRect();
		return {
			bottom: Math.round(bottom),
			height: Math.round(height),
			rest: card.dataset.rest ?? card.dataset.sheetStop,
			top: Math.round(top),
		};
	}, selector);
const rests = async (page, selector, rest, what) => {
	const at = await box(page, selector);
	say(at?.rest === rest, what, JSON.stringify(at));
	return at;
};
/** Presses the first button that shows or is named with these words. */
const press = async (page, words, inside = "body") => {
	const spot = await page.evaluate(
		(text, root) => {
			const button = [...document.querySelectorAll(`${root} button`)].find(
				(item) =>
					item.offsetParent !== null &&
					`${item.getAttribute("aria-label") ?? ""} ${item.textContent}`.includes(
						text
					)
			);
			if (!button) {
				return null;
			}
			const { height, left, top, width } = button.getBoundingClientRect();
			return [left + width / 2, top + height / 2];
		},
		words,
		inside
	);
	if (!spot) {
		say(false, `a button named ${words}`);
		return;
	}
	await page.touchscreen.tap(...spot);
	await wait(1200);
};
const address = (page) => page.evaluate(() => window.location.pathname);
const scrolled = (page, selector) =>
	page.evaluate(
		(query) =>
			Math.max(
				...[...document.querySelectorAll(`${query}, ${query} *`)].map(
					(part) => part.scrollTop
				)
			),
		selector
	);

async function lists() {
	const page = await open("/db/weapons", PHONE);
	let at = await rests(page, SHEET, "half", "a list opens at half");
	await shot(page, "1-list-half");
	await drag(page, [MIDDLE, at.top + 200], [MIDDLE, 120]);
	at = await rests(page, SHEET, "full", "pulled up by its content it is full");
	say((await scrolled(page, SHEET)) === 0, "the pull did not scroll the list");
	await shot(page, "2-list-full");
	await drag(page, [MIDDLE, 700], [MIDDLE, 300]);
	say((await scrolled(page, SHEET)) > 100, "at full height the list scrolls");
	await drag(page, [MIDDLE, 400], [MIDDLE, 460]);
	await rests(page, SHEET, "full", "from its middle, down scrolls the list");
	await page.evaluate((query) => {
		for (const part of document.querySelectorAll(`${query} *`)) {
			part.scrollTop = 0;
		}
	}, SHEET);
	await wait(300);
	await drag(page, [MIDDLE, 200], [MIDDLE, 560]);
	at = await rests(page, SHEET, "half", "at its top, down brings it to half");
	await page.touchscreen.tap(MIDDLE, at.top + 12);
	await wait(600);
	await rests(page, SHEET, "full", "a tap on the handle makes it full");
	await page.touchscreen.tap(MIDDLE, (await box(page, SHEET)).top + 12);
	await wait(600);
	at = await rests(page, SHEET, "half", "another tap brings it back");

	// The first weapon, then the ones beside it.
	const card = await page.evaluate((query) => {
		const first = document.querySelector(
			`${query} [data-layout] li button, ${query} [data-layout] li a`
		);
		first?.scrollIntoView({ block: "center" });
		const { height, left, top, width } = first.getBoundingClientRect();
		return [left + width / 2, top + height / 2];
	}, SHEET);
	await wait(300);
	await page.touchscreen.tap(...card);
	await wait(3500);
	const first = await address(page);
	at = await rests(page, SHEET, "half", `a weapon opens at half (${first})`);
	await shot(page, "5-record-half");
	await drag(page, [300, at.top + 45], [60, at.top + 50], 160);
	await wait(2500);
	const second = await address(page);
	say(second !== first, "a swipe opens the next weapon", second);
	await shot(page, "6-record-next");
	await drag(page, [MIDDLE, at.top + 12], [MIDDLE, 100]);
	await rests(page, SHEET, "full", "the record pulls up to full");
	await shot(page, "7-record-full");
	await drag(page, [100, 110], [340, 115], 160);
	await wait(1500);
	say((await address(page)) === first, "a swipe back opens the first again");
	await press(page, "Next record", SHEET);
	say((await address(page)) === second, "the button does the same");
	await page.evaluate(() => window.history.back());
	await wait(1500);
	say((await address(page)) === "/db/weapons", "Back goes to the list");
	await page.close();
}

/** Weapon skins have the longest filters, taller than half the phone. */
async function filters() {
	const page = await open("/db/weapon-skins", PHONE);
	await press(page, "Filters", SHEET);
	const inView = (query) => {
		const buttons = [...document.querySelectorAll(`${query} button`)];
		const { bottom } = buttons.at(-1).getBoundingClientRect();
		return Math.round(bottom);
	};
	let at = await rests(page, DRAWER, "half", "the filters open at half");
	say((await page.evaluate(inView, DRAWER)) < 844, "their button is in view");
	await shot(page, "3-filters-half");
	await drag(page, [MIDDLE, at.top + 150], [MIDDLE, 60]);
	at = await rests(page, DRAWER, "full", "the filters pull up to full");
	say((await page.evaluate(inView, DRAWER)) < 844, "their button is in view");
	await shot(page, "4-filters-full");
	await drag(page, [MIDDLE, at.top + 12], [MIDDLE, at.top + 400]);
	at = await rests(page, DRAWER, "half", "down again they are at half");
	await drag(page, [MIDDLE, at.top + 12], [MIDDLE, at.top + 250]);
	say((await box(page, DRAWER)) === null, "down once more they close");
	await page.close();
}

async function swipes() {
	const page = await open("/db", PHONE);
	const tab = () =>
		page.evaluate(
			(query) =>
				document.querySelector(`${query} [role='tab'][aria-selected='true']`)
					?.textContent,
			SHEET
		);
	const at = await box(page, SHEET);
	await drag(page, [90, at.top + 130], [330, at.top + 135], 160);
	say(
		(await tab()) === "Jobs",
		"a swipe goes from Browse to Jobs",
		await tab()
	);
	await shot(page, "8-tab-swiped");
	await drag(page, [90, at.top + 130], [330, at.top + 135], 160);
	say((await tab()) === "Legend", "and on to the Legend", await tab());
	await drag(page, [300, at.top + 130], [60, at.top + 135], 160);
	say((await tab()) === "Jobs", "the other way goes back", await tab());
	await drag(page, [MIDDLE, at.top + 12], [MIDDLE, 840]);
	say((await box(page, SHEET)) === null, "pulled off the bottom it closes");
	await page.close();
}

/** Where the pages of the tab sheet and the mark on its tabs are now. */
const pager = (page) =>
	page.evaluate((query) => {
		const sheet = document.querySelector(query);
		const tabs = [...sheet.querySelectorAll("[role='tab']")];
		const mark = sheet.querySelector("[role='tablist'] > span");
		const left = (part) => part.getBoundingClientRect().left;
		const panes = [...sheet.querySelectorAll("[data-pane]")];
		const width = panes[0].clientWidth;
		const rest = left(panes[0].parentElement.parentElement);
		return {
			/** The mark's place, in tabs from the left. */
			mark: (left(mark) - left(tabs[0])) / (left(tabs[1]) - left(tabs[0])),
			open: tabs.findIndex((tab) => tab.ariaSelected === "true"),
			/** How far each page is from its place, in widths of a page. */
			panes: Object.fromEntries(
				panes.map((pane) => [pane.dataset.pane, (left(pane) - rest) / width])
			),
			scrolled: Object.fromEntries(
				panes.map((pane) => [pane.dataset.pane, Math.round(pane.scrollTop)])
			),
			words: Object.fromEntries(
				panes.map((pane) => [pane.dataset.pane, pane.innerText.slice(0, 60)])
			),
		};
	}, SHEET);
const near = (a, b, by = 0.06) => Math.abs(a - b) <= by;

/** The tabs of the map's sheet slide with the finger: 0 Legend, 1 Jobs, 2 Browse. */
async function slides() {
	const page = await open("/db", PHONE);
	const { top } = await box(page, SHEET);
	const y = top + 150;
	const told = (read) => JSON.stringify(read);

	await hold(page, [330, y], [180, y], 400);
	let at = await pager(page);
	say(
		at.panes.browse < -0.05 && at.panes.browse > -0.2 && near(at.mark, 2),
		"past the last tab the page gives way a little",
		told(at)
	);
	await page.touchscreen.touchEnd();
	await wait(800);
	at = await pager(page);
	say(at.open === 2 && near(at.panes.browse, 0), "and comes back", told(at));

	await hold(page, [70, y], [240, y + 6], 900);
	at = await pager(page);
	say(
		near(at.panes.browse - at.panes.jobs, 1) &&
			near(at.mark, 2 - at.panes.browse),
		"held halfway, Jobs is beside Browse and the mark is between them",
		told(at)
	);
	say(at.panes.browse > 0.3, "the page is under the finger", told(at));
	await shot(page, "13-tab-held");
	await page.touchscreen.touchMove(150, y + 6);
	await wait(300);
	await page.touchscreen.touchEnd();
	await wait(800);
	at = await pager(page);
	say(
		at.open === 2 && near(at.mark, 2) && Object.keys(at.panes).length === 1,
		"let go too early it springs back",
		told(at)
	);

	await hold(page, [60, y], [320, y], 1200);
	await wait(200);
	await page.touchscreen.touchEnd();
	await wait(800);
	at = await pager(page);
	say(
		at.open === 1 && near(at.mark, 1),
		"a slow drag past half opens Jobs",
		told(at)
	);
	await drag(page, [90, y], [200, y], 100);
	at = await pager(page);
	say(at.open === 0 && near(at.mark, 0), "a flick opens the Legend", told(at));
	await shot(page, "14-tab-legend");
	await drag(page, [60, y], [300, y], 400);
	at = await pager(page);
	say(at.open === 0 && near(at.mark, 0), "the first tab stays", told(at));

	// Across two tabs, read while it slides.
	await page.evaluate((query) => {
		const tabs = document.querySelectorAll(`${query} [role='tab']`);
		window.slide = [];
		tabs[2].click();
		const mark = document.querySelector(`${query} [role='tablist'] > span`);
		const look = () => {
			const panes = [...document.querySelectorAll(`${query} [data-pane]`)];
			window.slide.push([
				mark.getBoundingClientRect().left,
				...panes.map((pane) => Math.round(pane.getBoundingClientRect().left)),
			]);
			if (window.slide.length < 40) {
				requestAnimationFrame(look);
			}
		};
		requestAnimationFrame(look);
	}, SHEET);
	await wait(1500);
	const slide = await page.evaluate(() => window.slide);
	at = await pager(page);
	say(
		at.open === 2 && near(at.mark, 2) && slide.some((row) => row.length === 3),
		"a tap from Legend to Browse slides both",
		told(at)
	);
	say(
		new Set(slide.map(([mark]) => Math.round(mark))).size > 3,
		"and the mark with them",
		told(slide.map(([mark]) => Math.round(mark)))
	);

	// From the middle of a page and back to it.
	await page.evaluate((query) => {
		document.querySelector(`${query} [data-pane='browse']`).scrollTop = 500;
	}, SHEET);
	await wait(300);
	await drag(page, [90, y], [330, y], 160);
	at = await pager(page);
	say(
		at.open === 1 && at.scrolled.jobs === 0,
		"from a scrolled page, Jobs starts at its top",
		told(at)
	);
	await hold(page, [320, y], [150, y], 600);
	at = await pager(page);
	say(
		at.scrolled.browse === 500,
		"Browse comes in where it was left",
		told(at)
	);
	await page.touchscreen.touchMove(60, y);
	await page.touchscreen.touchEnd();
	await wait(1200);
	at = await pager(page);
	say(at.open === 2 && at.scrolled.browse === 500, "and stays there", told(at));
	await page.evaluate(() => window.history.back());
	await wait(1000);
	at = await pager(page);
	say(
		at.open !== 2 && near(at.mark, at.open),
		"Back goes to the tab before",
		told(at)
	);
	await page.close();

	// Up and down still scrolls and pulls, and reduced motion does not slide.
	const quiet = await open("/db/weapons", PHONE);
	await quiet.emulateMediaFeatures([
		{ name: "prefers-color-scheme", value: THEME },
		{ name: "prefers-reduced-motion", value: "reduce" },
	]);
	await hold(quiet, [80, y], [200, y], 400);
	at = await pager(quiet);
	say(at.words.browse.includes("Weapons"), "a list slides as it is", told(at));
	await quiet.touchscreen.touchMove(320, y);
	await quiet.touchscreen.touchEnd();
	await wait(80);
	at = await pager(quiet);
	say(
		at.open === 1 && near(at.panes.jobs, 0) && near(at.mark, 1),
		"with reduced motion the tab is there at once",
		told(at)
	);
	await quiet.close();
}

async function cards() {
	const page = await open("/", PHONE);
	await press(page, "Pick another map");
	let at = await rests(page, DRAWER, "half", "the map picker opens at half");
	say(at.top > 400, "and was not moved by its list", JSON.stringify(at));
	await shot(page, "9-maps-half");
	// A headless browser has no keyboard: the room it takes is set by hand.
	await page.tap(`${DRAWER} [data-list-search]`);
	await page.evaluate(() =>
		document.documentElement.style.setProperty("--keyboard", "300px")
	);
	await wait(800);
	at = await rests(page, DRAWER, "full", "typing makes it full");
	say(
		at.bottom <= 544 && at.top >= 0,
		"above the keyboard",
		JSON.stringify(at)
	);
	await page.keyboard.type("ruins");
	await shot(page, "10-maps-keyboard");
	await page.evaluate(() => {
		document.activeElement?.blur();
		document.documentElement.style.setProperty("--keyboard", "0px");
	});
	await wait(600);
	await page.touchscreen.tap(MIDDLE, 8);
	await wait(900);
	say((await box(page, DRAWER)) === null, "a tap outside closes it");

	await press(page, "Toggle theme");
	const short = await box(page, DRAWER);
	say(
		short?.height < 340,
		"a short menu keeps its height",
		JSON.stringify(short)
	);
	await shot(page, "11-menu");
	await drag(page, [MIDDLE, short.top + 12], [MIDDLE, 200]);
	const after = await box(page, DRAWER);
	say(after?.height === short.height, "and does not pull taller");
	await drag(page, [MIDDLE, short.top + 12], [MIDDLE, short.top + 140]);
	say((await box(page, DRAWER)) === null, "pulled down it closes");
	await press(page, "Map settings");
	await shot(page, "12-settings");
	await page.close();
}

async function bigger(name, viewport) {
	const page = await open("/db/weapons", viewport);
	await shot(page, `${name}-list`);
	await press(page, "Pick another map");
	say((await box(page, DRAWER)) === null, `${name}: the maps are a popover`);
	await shot(page, `${name}-maps`);
	await page.close();
}

const parts = [
	lists,
	filters,
	swipes,
	slides,
	cards,
	() => bigger("ipad", { ...PHONE, height: 1180, width: 820 }),
	() => bigger("desktop", { deviceScaleFactor: 1, height: 900, width: 1440 }),
];
for (const part of parts) {
	try {
		// biome-ignore lint/performance/noAwaitInLoops: one phone after the other
		await part();
	} catch (error) {
		say(false, "stopped", error.stack);
	}
}
await browser.close();
process.exitCode = failed > 0 ? 1 : 0;

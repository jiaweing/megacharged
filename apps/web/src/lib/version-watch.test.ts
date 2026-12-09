/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	CHECK_EVERY_MS,
	createTypingTracker,
	DEV_BUILD,
	dueForCheck,
	fullLoadTarget,
	isNewBuild,
	type LinkClick,
	MIN_CHECK_GAP_MS,
	servedBuild,
	startVersionWatch,
	VERSION_RELOAD_KEY,
	type WatchEnv,
} from "./version-watch";

describe("servedBuild", () => {
	test("reads the build id", () => {
		expect(servedBuild({ build: "abc" })).toBe("abc");
		expect(servedBuild({ build: " abc\n" })).toBe("abc");
	});
	test("null for anything else", () => {
		expect(servedBuild(null)).toBeNull();
		expect(servedBuild("abc")).toBeNull();
		expect(servedBuild({})).toBeNull();
		expect(servedBuild({ build: "" })).toBeNull();
		expect(servedBuild({ build: 3 })).toBeNull();
	});
});

describe("isNewBuild", () => {
	test("differs", () => {
		expect(isNewBuild("a", "b")).toBe(true);
	});
	test("same, missing or dev", () => {
		expect(isNewBuild("a", "a")).toBe(false);
		expect(isNewBuild("a", null)).toBe(false);
		expect(isNewBuild("", "b")).toBe(false);
		expect(isNewBuild(DEV_BUILD, "b")).toBe(false);
		expect(isNewBuild("a", DEV_BUILD)).toBe(false);
	});
});

describe("dueForCheck", () => {
	test("first check is always due", () => {
		expect(dueForCheck(0, null)).toBe(true);
	});
	test("waits out the gap", () => {
		expect(dueForCheck(1000 + MIN_CHECK_GAP_MS - 1, 1000)).toBe(false);
		expect(dueForCheck(1000 + MIN_CHECK_GAP_MS, 1000)).toBe(true);
	});
});

const PAGE = "https://mc.jiaweing.com/db/monster";

function click(href: string | null, extra: Partial<LinkClick> = {}): LinkClick {
	return {
		altKey: false,
		button: 0,
		ctrlKey: false,
		defaultPrevented: false,
		link: href === null ? null : { download: false, href, target: "" },
		metaKey: false,
		shiftKey: false,
		...extra,
	};
}

describe("fullLoadTarget", () => {
	test("plain same-site link", () => {
		expect(fullLoadTarget(click("/map"), PAGE)).toBe(
			"https://mc.jiaweing.com/map"
		);
		expect(fullLoadTarget(click("https://mc.jiaweing.com/db?q=a"), PAGE)).toBe(
			"https://mc.jiaweing.com/db?q=a"
		);
	});
	test("other site, no link, modified or handled clicks", () => {
		expect(fullLoadTarget(click("https://supercell.com/"), PAGE)).toBeNull();
		expect(fullLoadTarget(click(null), PAGE)).toBeNull();
		expect(fullLoadTarget(click("/map", { metaKey: true }), PAGE)).toBeNull();
		expect(fullLoadTarget(click("/map", { ctrlKey: true }), PAGE)).toBeNull();
		expect(fullLoadTarget(click("/map", { shiftKey: true }), PAGE)).toBeNull();
		expect(fullLoadTarget(click("/map", { altKey: true }), PAGE)).toBeNull();
		expect(fullLoadTarget(click("/map", { button: 1 }), PAGE)).toBeNull();
		expect(
			fullLoadTarget(click("/map", { defaultPrevented: true }), PAGE)
		).toBeNull();
	});
	test("new tab, download and same-page jump", () => {
		expect(
			fullLoadTarget(
				click(null, {
					link: { download: false, href: "/map", target: "_blank" },
				}),
				PAGE
			)
		).toBeNull();
		expect(
			fullLoadTarget(
				click(null, { link: { download: true, href: "/x.zip", target: "" } }),
				PAGE
			)
		).toBeNull();
		expect(fullLoadTarget(click("#drops"), PAGE)).toBeNull();
		expect(
			fullLoadTarget(
				click(null, {
					link: { download: false, href: "/map", target: "_self" },
				}),
				PAGE
			)
		).toBe("https://mc.jiaweing.com/map");
	});
});

describe("typing tracker", () => {
	test("only fields still on the page with text count", () => {
		const typing = createTypingTracker();
		const field = { isConnected: true, value: "" };
		typing.note(field);
		expect(typing.hasText()).toBe(false);
		field.value = "skul";
		expect(typing.hasText()).toBe(true);
		field.value = "  ";
		expect(typing.hasText()).toBe(false);
		field.value = "skul";
		field.isConnected = false;
		expect(typing.hasText()).toBe(false);
	});
	test("editable text and fields without a value", () => {
		const typing = createTypingTracker();
		typing.note({ isConnected: true });
		expect(typing.hasText()).toBe(false);
		typing.note({
			isConnected: true,
			isContentEditable: true,
			textContent: "hi",
		});
		expect(typing.hasText()).toBe(true);
		typing.note(null);
	});
});

/* A stand-in browser with a clock, a server build and recorded effects. */
function fakeEnv() {
	const listeners = new Map<string, ((event: unknown) => void)[]>();
	const state = {
		clock: 0,
		hidden: false,
		intervals: [] as { handler: () => void; ms: number }[],
		loads: [] as string[],
		questions: 0,
		reloads: 0,
		served: "build-1" as string | null,
		store: new Map<string, string>(),
		typed: false,
	};
	const env: WatchEnv = {
		clearInterval: () => {
			state.intervals = [];
		},
		fetchBuild: () => {
			state.questions += 1;
			return Promise.resolve(state.served);
		},
		hasTypedText: () => state.typed,
		isHidden: () => state.hidden,
		listen: (where, type, listener) => {
			const key = `${where}:${type}`;
			listeners.set(key, [...(listeners.get(key) ?? []), listener]);
			return () => listeners.set(key, []);
		},
		load: (href) => state.loads.push(href),
		now: () => state.clock,
		readClick: (event) => event as LinkClick,
		reload: () => {
			state.reloads += 1;
		},
		setInterval: (handler, ms) => {
			state.intervals.push({ handler, ms });
			return 1;
		},
		storage: {
			getItem: (key) => state.store.get(key) ?? null,
			setItem: (key, value) => {
				state.store.set(key, value);
			},
		},
		url: () => PAGE,
	};
	const fire = async (key: string, event: unknown = {}) => {
		for (const listener of listeners.get(key) ?? []) {
			listener(event);
		}
		await Promise.resolve();
		await Promise.resolve();
	};
	const tick = async () => {
		for (const interval of state.intervals) {
			interval.handler();
		}
		await Promise.resolve();
		await Promise.resolve();
	};
	return { env, fire, state, tick };
}

function clickEvent(href: string) {
	let prevented = false;
	return {
		event: {
			...click(href),
			preventDefault: () => {
				prevented = true;
			},
		},
		prevented: () => prevented,
	};
}

describe("startVersionWatch", () => {
	test("asks on an interval of a few minutes", () => {
		const { env, state } = fakeEnv();
		startVersionWatch("build-1", env);
		expect(state.intervals.map((i) => i.ms)).toEqual([CHECK_EVERY_MS]);
	});

	test("same build: links stay client-side", async () => {
		const { env, fire, state } = fakeEnv();
		startVersionWatch("build-1", env);
		await fire("window:focus");
		expect(state.questions).toBe(1);
		const { event, prevented } = clickEvent("/map");
		await fire("document:click", event);
		expect(prevented()).toBe(false);
		expect(state.loads).toEqual([]);
	});

	test("focus and visibility bursts ask once per gap", async () => {
		const { env, fire, state } = fakeEnv();
		startVersionWatch("build-1", env);
		await fire("window:focus");
		await fire("document:visibilitychange");
		expect(state.questions).toBe(1);
		state.clock = MIN_CHECK_GAP_MS;
		await fire("window:focus");
		expect(state.questions).toBe(2);
	});

	test("new build: the next link click is a full load", async () => {
		const { env, fire, state, tick } = fakeEnv();
		startVersionWatch("build-1", env);
		state.served = "build-2";
		await tick();
		const { event, prevented } = clickEvent("/map");
		await fire("document:click", event);
		expect(prevented()).toBe(true);
		expect(state.loads).toEqual(["https://mc.jiaweing.com/map"]);
		expect(state.reloads).toBe(0);
	});

	test("new build stops further questions", async () => {
		const { env, state, tick } = fakeEnv();
		startVersionWatch("build-1", env);
		state.served = "build-2";
		await tick();
		state.clock = CHECK_EVERY_MS;
		await tick();
		expect(state.questions).toBe(1);
	});

	test("typed text keeps the client-side move", async () => {
		const { env, fire, state, tick } = fakeEnv();
		startVersionWatch("build-1", env);
		state.served = "build-2";
		await tick();
		state.typed = true;
		const { event, prevented } = clickEvent("/map");
		await fire("document:click", event);
		expect(prevented()).toBe(false);
		await fire("window:popstate");
		expect(state.reloads).toBe(0);
	});

	test("back and forward after a new build reload the new address", async () => {
		const { env, fire, state, tick } = fakeEnv();
		startVersionWatch("build-1", env);
		state.served = "build-2";
		await tick();
		await fire("window:popstate");
		expect(state.reloads).toBe(1);
	});

	test("hidden tab reloads quietly, once per build", async () => {
		const { env, state, tick } = fakeEnv();
		state.hidden = true;
		startVersionWatch("build-1", env);
		state.served = "build-2";
		await tick();
		expect(state.reloads).toBe(1);
		expect(state.store.get(VERSION_RELOAD_KEY)).toBe("build-2");

		/* The reload still got the old page (a stale cache): no second reload. */
		const again = fakeEnv();
		again.state.hidden = true;
		again.state.served = "build-2";
		again.state.store = state.store;
		startVersionWatch("build-1", again.env);
		await again.tick();
		await again.fire("document:visibilitychange");
		expect(again.state.reloads).toBe(0);
	});

	test("visible tab reloads when it is hidden, unless text is typed", async () => {
		const { env, fire, state, tick } = fakeEnv();
		startVersionWatch("build-1", env);
		state.served = "build-2";
		await tick();
		expect(state.reloads).toBe(0);
		state.typed = true;
		state.hidden = true;
		await fire("document:visibilitychange");
		expect(state.reloads).toBe(0);
		state.typed = false;
		await fire("document:visibilitychange");
		expect(state.reloads).toBe(1);
	});

	test("a failed question waits for the next one", async () => {
		const { env, state, tick } = fakeEnv();
		env.fetchBuild = () => Promise.reject(new Error("502"));
		startVersionWatch("build-1", env);
		await tick();
		expect(state.reloads).toBe(0);
		env.fetchBuild = () => Promise.resolve("build-2");
		state.clock = CHECK_EVERY_MS;
		state.hidden = true;
		await tick();
		expect(state.reloads).toBe(1);
	});

	test("dev pages never reload", async () => {
		const { env, state, tick } = fakeEnv();
		state.hidden = true;
		state.served = "build-2";
		startVersionWatch(DEV_BUILD, env);
		await tick();
		expect(state.reloads).toBe(0);
	});

	test("stop removes listeners and the interval", async () => {
		const { env, fire, state } = fakeEnv();
		const stop = startVersionWatch("build-1", env);
		stop();
		await fire("window:focus");
		expect(state.questions).toBe(0);
		expect(state.intervals).toEqual([]);
	});
});

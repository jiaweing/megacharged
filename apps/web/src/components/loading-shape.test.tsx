/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { type EntityKind, KIND_INFO } from "@mocodb/game-data/kinds";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { fillerSort, KIND_LOOK } from "@/lib/screen/filler";

import { LoadingShape } from "./loading-shape";
import { DailyJobs } from "./map/daily-jobs";
import type { DailyJobsState } from "./map/use-daily-jobs";
import { ListShape } from "./screen/list-shape";
import { RecordShape } from "./screen/record-shape";

/*
 * The loading shapes are the real parts with stand-in words: they must never
 * be read out, reached with the keyboard or fetch a picture, and every kind
 * of record must have one.
 */

const KINDS = Object.keys(KIND_INFO) as EntityKind[];

const noop = () => undefined;

const markup = (ui: ReactNode): string => renderToStaticMarkup(ui);

/** Where the stand-in parts start: everything before it is for everyone. */
const partsAt = (html: string): number => html.indexOf("data-loading-shape");

describe("loading shapes", () => {
	test("say what is loading and keep the stand-in words to themselves", () => {
		const html = markup(
			createElement(LoadingShape, {
				// biome-ignore lint/correctness/noChildrenProp: the prop is required, so createElement needs it here
				children: "stand in",
				label: "Loading the weapons.",
			})
		);
		const parts = partsAt(html);
		expect(html.indexOf("Loading the weapons.")).toBeLessThan(parts);
		expect(html.indexOf("stand in")).toBeGreaterThan(parts);
		expect(html).toMatch(/<div[^>]*aria-hidden="true"[^>]*data-loading-shape/);
		expect(html).toMatch(/<div[^>]*data-loading-shape[^>]*inert/);
	});

	test.each(KINDS)("a list and a record of kind %s have one", (kind) => {
		const list = markup(
			createElement(ListShape, {
				count: 3,
				gridClassName: "",
				kind,
				label: "Loading.",
			})
		);
		expect(list.match(/<li>/g)).toHaveLength(3);
		expect(list).not.toContain("<img");

		const record = markup(
			createElement(RecordShape, { history: true, kind, label: "Loading." })
		);
		expect(record).toContain("Version history");
		expect(record).not.toContain("<img");
		const { facts, numbers } = KIND_LOOK[kind];
		expect(record.match(/<dt/g)?.length ?? 0).toBe(
			facts?.length ?? numbers
		);
	});

	test("a long list draws one screen of cards", () => {
		const html = markup(
			createElement(ListShape, {
				count: 838,
				gridClassName: "",
				kind: "outfit",
				label: "Loading.",
			})
		);
		expect(html.match(/<li>/g)).toHaveLength(12);
	});

	test("a card on its way leads with the longest words of its kind", () => {
		const html = markup(
			createElement(ListShape, {
				gridClassName: "",
				kind: "passive",
				label: "Loading.",
			})
		);
		expect(html).toContain("zap damage per gadget use");
	});

	test("a list that sorts by its lead number names that sort at once", () => {
		expect(fillerSort("monster")?.label).toBe("Most damage");
		expect(fillerSort("area")?.label).toBe("Most hunters");
		expect(fillerSort("event")).toBeUndefined();
		for (const kind of KINDS) {
			expect(Boolean(fillerSort(kind))).toBe(KIND_LOOK[kind].sorted ?? false);
		}
	});

	test("the daily jobs keep their title and link nowhere while they load", () => {
		const jobs: DailyJobsState = {
			answer: { status: "loading" },
			clearMap: noop,
			cycle: noop,
			marks: { done: [], shown: [] },
			places: [],
			reset: noop,
		};
		const html = markup(
			createElement(DailyJobs, {
				jobs,
				onGo: noop,
				onOpenPlace: noop,
				stage: { markers: [], param: "", places: [] },
			})
		);
		expect(html.indexOf("Daily jobs")).toBeLessThan(partsAt(html));
		expect(html).not.toContain("<img");
		expect(html).not.toContain("href=");
	});
});

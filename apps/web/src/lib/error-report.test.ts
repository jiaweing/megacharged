/// <reference types="bun" />
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import {
	FIELD_MAX,
	parseClientError,
	REPORT_MAX_BYTES,
	REPORT_SOURCES,
} from "./client-error";
import { buildReport, pageAddress } from "./error-report";
import { trail } from "./trail";

const PAGE = "https://megacharged.example/db?q=my+secret+text&map=cave";

describe("pageAddress", () => {
	test("leaves out a search and keeps the rest as it was", () => {
		expect(pageAddress(PAGE)).toBe("https://megacharged.example/db?map=cave");
		const plain = "https://megacharged.example/?map=cave&at=1,2,3";
		expect(pageAddress(plain)).toBe(plain);
	});
});

describe("buildReport", () => {
	const before = Object.getOwnPropertyDescriptor(globalThis, "window");

	beforeEach(() => {
		Object.defineProperty(globalThis, "window", {
			configurable: true,
			value: {
				devicePixelRatio: 2,
				innerHeight: 844,
				innerWidth: 390,
				location: { href: PAGE },
			},
		});
	});

	afterEach(() => {
		if (before) {
			Object.defineProperty(globalThis, "window", before);
		} else {
			Reflect.deleteProperty(globalThis, "window");
		}
	});

	test("carries what was open and the last steps, never what was typed", () => {
		trail.pageOpened("/");
		trail.mapShown("cave", ["boss"]);
		trail.recordOpened("boss/big-red");
		trail.searchRun("my secret text".length, 3);
		const report = buildReport("page", new Error("broken"));
		expect(report).toMatchObject({
			layers: ["boss"],
			map: "cave",
			message: "broken",
			record: "boss/big-red",
			source: "page",
		});
		expect(report.breadcrumbs?.at(-1)).toMatchObject({
			chars: 14,
			results: 3,
			step: "search",
		});
		expect(JSON.stringify(report)).not.toContain("secret");
	});

	test("the longest report still fits what the route reads", () => {
		for (let step = 0; step < 40; step += 1) {
			trail.pageOpened(`/${"p".repeat(118)}`);
		}
		trail.mapShown(
			"m".repeat(80),
			Array.from({ length: 32 }, () => "l".repeat(30))
		);
		trail.recordOpened(`${"k".repeat(30)}/${"s".repeat(100)}`);
		const error = new Error("m".repeat(50_000));
		error.stack = "s".repeat(50_000);
		const report = buildReport("model", error, "/m.glb".repeat(50));
		const body = JSON.stringify(report);
		expect(body.length).toBeLessThan(REPORT_MAX_BYTES);
		expect(report.stack).toHaveLength(FIELD_MAX.stack);
		expect(parseClientError(JSON.parse(body))).toEqual(JSON.parse(body));
	});

	test("a report of the 3D viewer names its model", () => {
		for (const source of REPORT_SOURCES) {
			const report = buildReport(source, new Error("404"), "/models/red.glb");
			expect(parseClientError(report)).toMatchObject({
				model: "/models/red.glb",
				source,
			});
		}
	});
});

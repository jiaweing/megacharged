/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	type ClientErrorReport,
	createRateLimiter,
	FIELD_MAX,
	parseClientError,
} from "./client-error";
import { createReportGate, detailsText, newErrorId } from "./error-report";

const SAFE_ID = /^[A-Za-z0-9_-]{12}$/;

/* A page on an example site, not the real one. */
const REPORT = {
	build: "AbC123_build",
	device: "Mozilla/5.0 (Example) | 390x844 @3x | iOS",
	digest: "1234567890",
	id: "Xy_9-abcDEF1",
	message: "Cannot read properties of undefined",
	session: "Tab_session1",
	source: "page",
	stack:
		"TypeError: Cannot read properties of undefined\n    at Pin (map.js:1:2)",
	url: "https://megacharged.example/map?pin=abc",
} as const;

describe("parseClientError", () => {
	test("keeps a whole report as it was sent", () => {
		expect(parseClientError(REPORT)).toEqual(REPORT);
	});

	test("needs only an id, message, page, device and source", () => {
		const { build: _b, digest: _d, session: _n, stack: _s, ...bare } = REPORT;
		expect(parseClientError(bare)).toEqual(bare);
		expect(
			parseClientError({
				...bare,
				build: null,
				digest: "",
				session: "",
				stack: "  ",
			})
		).toEqual(bare);
	});

	test("cuts long text to its limit and trims it", () => {
		const report = parseClientError({
			...REPORT,
			message: `  ${"m".repeat(FIELD_MAX.message + 50)}  `,
			stack: "s".repeat(FIELD_MAX.stack * 2),
		});
		expect(report?.message).toHaveLength(FIELD_MAX.message);
		expect(report?.stack).toHaveLength(FIELD_MAX.stack);
	});

	test("keeps what was open and the steps before, and the model", () => {
		const whole = {
			...REPORT,
			breadcrumbs: [{ ago: 3, at: "/db", step: "page" }],
			layers: ["boss"],
			map: "cave",
			model: "/models/red.glb?v=1a",
			record: "boss/big-red",
			source: "model",
		};
		expect(parseClientError(whole)).toEqual(whole as ClientErrorReport);
	});

	test("an odd added field is left out and the report still counts", () => {
		expect(
			parseClientError({
				...REPORT,
				breadcrumbs: 5,
				layers: "boss",
				map: {},
				model: ["red.glb"],
				record: null,
				typed: "not a field",
			})
		).toEqual(REPORT);
		expect(
			parseClientError({ ...REPORT, model: "m".repeat(FIELD_MAX.model + 9) })
				?.model
		).toHaveLength(FIELD_MAX.model);
	});

	test("turns away what is not a report", () => {
		for (const body of [null, "text", 42, [REPORT], {}]) {
			expect(parseClientError(body)).toBeNull();
		}
	});

	test("turns away a missing or odd id, build, digest or session", () => {
		for (const field of ["id", "build", "digest", "session"] as const) {
			for (const odd of ["a b", "x".repeat(65), "<b>", 7]) {
				expect(parseClientError({ ...REPORT, [field]: odd })).toBeNull();
			}
		}
		expect(parseClientError({ ...REPORT, id: undefined })).toBeNull();
	});

	test("turns away blank text, an odd source or a page off the web", () => {
		expect(parseClientError({ ...REPORT, message: "   " })).toBeNull();
		expect(parseClientError({ ...REPORT, message: 5 })).toBeNull();
		expect(parseClientError({ ...REPORT, device: "" })).toBeNull();
		expect(parseClientError({ ...REPORT, source: "server" })).toBeNull();
		expect(parseClientError({ ...REPORT, stack: { at: 1 } })).toBeNull();
		for (const url of ["", "/map", "javascript:alert(1)", "file:///etc"]) {
			expect(parseClientError({ ...REPORT, url })).toBeNull();
		}
	});
});

describe("createRateLimiter", () => {
	test("lets a key through up to the limit, then in the next window", () => {
		const allow = createRateLimiter({ limit: 2, maxKeys: 10, windowMs: 1000 });
		expect(allow("a", 0)).toBe(true);
		expect(allow("a", 10)).toBe(true);
		expect(allow("a", 20)).toBe(false);
		expect(allow("b", 20)).toBe(true);
		expect(allow("a", 1000)).toBe(true);
	});

	test("forgets old keys once it holds too many", () => {
		const allow = createRateLimiter({ limit: 1, maxKeys: 2, windowMs: 1000 });
		expect(allow("a", 0)).toBe(true);
		expect(allow("b", 0)).toBe(true);
		expect(allow("c", 0)).toBe(true);
		expect(allow("c", 0)).toBe(false);
	});
});

describe("error reports in the browser", () => {
	test("a new error id is 12 safe characters, and new each time", () => {
		const ids = new Set(Array.from({ length: 50 }, newErrorId));
		expect(ids.size).toBe(50);
		for (const id of ids) {
			expect(id).toMatch(SAFE_ID);
			expect(parseClientError({ ...REPORT, id })?.id).toBe(id);
		}
	});

	test("the gate sends each error once and five at most", () => {
		const gate = createReportGate(5);
		expect(gate("a")).toBe(true);
		expect(gate("a")).toBe(false);
		for (const key of ["b", "c", "d", "e"]) {
			expect(gate(key)).toBe(true);
		}
		expect(gate("f")).toBe(false);
	});

	test("the copied details name the id, code, build, session, page and device", () => {
		const report: ClientErrorReport = REPORT;
		expect(detailsText(report)).toBe(
			[
				"Error id: Xy_9-abcDEF1",
				"Error code: 1234567890",
				"Build: AbC123_build",
				"Session: Tab_session1",
				"Page: https://megacharged.example/map?pin=abc",
				"Device: Mozilla/5.0 (Example) | 390x844 @3x | iOS",
			].join("\n")
		);
		const { build: _b, digest: _d, session: _n, ...bare } = REPORT;
		expect(detailsText(bare)).not.toContain("Build:");
		expect(detailsText(bare)).not.toContain("Error code:");
		expect(detailsText(bare)).not.toContain("Session:");
	});
});

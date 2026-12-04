import { describe, expect, test } from "bun:test";
import { Hono } from "hono";

import { parseOrigins, webCors } from "../src/origins";

/* Example origins, not real deployments. */
const SITE = "https://mocodb.example";
const LOCAL = "http://localhost:3001";
const OK = 200;
const NO_CONTENT = 204;

describe("parseOrigins", () => {
	test("reads one or more comma-separated origins", () => {
		expect(parseOrigins(LOCAL)).toEqual([LOCAL]);
		expect(parseOrigins(` ${SITE} , ${LOCAL},`)).toEqual([SITE, LOCAL]);
		expect(parseOrigins(`${SITE},${SITE}`)).toEqual([SITE]);
	});

	test("rejects empty lists, paths, trailing slashes and other protocols", () => {
		expect(() => parseOrigins(" , ")).toThrow("at least one");
		expect(() => parseOrigins("mocodb.example")).toThrow("not a URL");
		expect(() => parseOrigins(`${SITE}/`)).toThrow("bare http(s) origin");
		expect(() => parseOrigins(`${SITE}/db`)).toThrow("bare http(s) origin");
		expect(() => parseOrigins("ftp://mocodb.example")).toThrow(
			"bare http(s) origin"
		);
	});
});

describe("webCors", () => {
	const app = new Hono();
	app.use("/*", webCors([SITE, LOCAL]));
	app.get("/api/maps/area/x.png", (c) => c.text("png"));

	const get = (origin: string) =>
		app.request("/api/maps/area/x.png", { headers: { Origin: origin } });

	test("allows every listed origin, with credentials", async () => {
		for (const origin of [SITE, LOCAL]) {
			// biome-ignore lint/performance/noAwaitInLoops: two requests, order kept for readable failures
			const res = await get(origin);
			expect(res.status).toBe(OK);
			expect(res.headers.get("Access-Control-Allow-Origin")).toBe(origin);
			expect(res.headers.get("Access-Control-Allow-Credentials")).toBe("true");
		}
	});

	test("does not allow an origin that is not listed", async () => {
		const res = await get("https://other.example");
		expect(res.headers.get("Access-Control-Allow-Origin")).toBeNull();
	});

	test("answers the preflight of a listed origin", async () => {
		const res = await app.request("/api/maps/area/x.png", {
			headers: { "Access-Control-Request-Method": "GET", Origin: SITE },
			method: "OPTIONS",
		});
		expect(res.status).toBe(NO_CONTENT);
		expect(res.headers.get("Access-Control-Allow-Origin")).toBe(SITE);
	});
});

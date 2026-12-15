import { describe, expect, test } from "bun:test";
import { Hono } from "hono";

import { webCors } from "../src/origins";
import {
	DEV_BUILD,
	REQUEST_ID_HEADER,
	SESSION_HEADER,
	sanitizeRequestId,
	serverBuild,
	traceErrors,
	traceRequests,
} from "../src/trace";

const BUILD = "b123";
const SITE = "https://mocodb.example";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("sanitizeRequestId", () => {
	test("keeps a short id of letters, digits, dots, underscores and dashes", () => {
		expect(sanitizeRequestId("abc-123_x.y")).toBe("abc-123_x.y");
		expect(sanitizeRequestId("a".repeat(64))).toBe("a".repeat(64));
	});

	test("drops a missing, empty, long or odd id", () => {
		expect(sanitizeRequestId(undefined)).toBeUndefined();
		expect(sanitizeRequestId(null)).toBeUndefined();
		expect(sanitizeRequestId("")).toBeUndefined();
		expect(sanitizeRequestId("a".repeat(65))).toBeUndefined();
		for (const odd of ["a b", "a/b", "a\nb", "<script>", "id=1", "ü"]) {
			expect(sanitizeRequestId(odd)).toBeUndefined();
		}
	});
});

describe("serverBuild", () => {
	test("is the development build outside production", () => {
		expect(serverBuild(new URL("file:///nowhere/BUILD_ID"))).toBe(DEV_BUILD);
	});
});

/** An app with the trace in front, and the JSON lines it wrote. */
const tracedApp = () => {
	const lines: Record<string, unknown>[] = [];
	const write = (line: string) => {
		lines.push(JSON.parse(line) as Record<string, unknown>);
	};
	const app = new Hono();
	app.use(traceRequests({ build: BUILD, write }));
	app.onError(traceErrors({ build: BUILD, write }));
	app.use("/*", webCors([SITE]));
	app.get("/api/ok", (c) => c.json({ ok: true }));
	app.get("/api/boom", () => {
		throw new Error("kaboom");
	});
	return { app, lines };
};

describe("traceRequests", () => {
	test("answers with the id it was sent and logs one line", async () => {
		const { app, lines } = tracedApp();
		const response = await app.request("/api/ok?token=secret", {
			headers: { [REQUEST_ID_HEADER]: "web-abc.1" },
		});
		expect(response.status).toBe(200);
		expect(response.headers.get(REQUEST_ID_HEADER)).toBe("web-abc.1");
		expect(lines).toHaveLength(1);
		const [line] = lines;
		expect(line).toMatchObject({
			build: BUILD,
			id: "web-abc.1",
			kind: "request",
			method: "GET",
			path: "/api/ok",
			status: 200,
		});
		expect(typeof line?.ms).toBe("number");
		expect(typeof line?.ts).toBe("string");
		expect(JSON.stringify(line)).not.toContain("secret");
	});

	test("makes a new id when none or an odd one is sent", async () => {
		const { app, lines } = tracedApp();
		const plain = await app.request("/api/ok");
		const odd = await app.request("/api/ok", {
			headers: { [REQUEST_ID_HEADER]: "x".repeat(65) },
		});
		expect(plain.headers.get(REQUEST_ID_HEADER)).toMatch(UUID);
		expect(odd.headers.get(REQUEST_ID_HEADER)).toMatch(UUID);
		expect(lines.map((line) => line.id)).toEqual([
			plain.headers.get(REQUEST_ID_HEADER),
			odd.headers.get(REQUEST_ID_HEADER),
		]);
	});

	test("logs the tab's session id beside the request id", async () => {
		const { app, lines } = tracedApp();
		await app.request("/api/ok", {
			headers: { [SESSION_HEADER]: "Tab_session1" },
		});
		await app.request("/api/ok", {
			headers: { [SESSION_HEADER]: "not a session" },
		});
		await app.request("/api/ok");
		expect(lines.map((line) => line.session)).toEqual([
			"Tab_session1",
			undefined,
			undefined,
		]);
	});

	test("lets the web app send its session id across origins", async () => {
		const { app } = tracedApp();
		const response = await app.request("/api/ok", {
			headers: {
				"Access-Control-Request-Headers": SESSION_HEADER,
				"Access-Control-Request-Method": "GET",
				Origin: SITE,
			},
			method: "OPTIONS",
		});
		expect(response.headers.get("Access-Control-Allow-Headers")).toContain(
			SESSION_HEADER
		);
		expect(response.headers.get("Access-Control-Max-Age")).toBe("7200");
	});

	test("lets the web app read the id across origins", async () => {
		const { app } = tracedApp();
		const response = await app.request("/api/ok", {
			headers: { Origin: SITE },
		});
		expect(response.headers.get("Access-Control-Expose-Headers")).toContain(
			REQUEST_ID_HEADER
		);
	});
});

describe("traceErrors", () => {
	test("logs the stack and answers a JSON 500 with the request id", async () => {
		const { app, lines } = tracedApp();
		const response = await app.request("/api/boom", {
			headers: { [REQUEST_ID_HEADER]: "boom-1" },
		});
		expect(response.status).toBe(500);
		expect(response.headers.get(REQUEST_ID_HEADER)).toBe("boom-1");
		expect(await response.json()).toEqual({
			error: "server error",
			id: "boom-1",
		});
		const error = lines.find((line) => line.kind === "error");
		expect(error).toMatchObject({
			build: BUILD,
			error: "kaboom",
			id: "boom-1",
			path: "/api/boom",
		});
		expect(String(error?.stack)).toContain("kaboom");
		expect(lines.find((line) => line.kind === "request")).toMatchObject({
			id: "boom-1",
			status: 500,
		});
	});
});

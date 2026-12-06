/// <reference types="bun" />

import { afterAll, describe, expect, test } from "bun:test";
import { serve } from "bun";

import { FORWARD_MARK, forwardAuth } from "./forward";
import {
	API,
	CLIENT_IP_HEADER,
	OTHER_COOKIE,
	SESSION_COOKIE,
	WEB,
} from "./forward.fixtures";

/* Whole calls through the forwarding, against a recorded and a real stand-in for the auth API. */

const OK = 200;
const FOUND = 302;
const NOT_FOUND = 404;
const METHOD_NOT_ALLOWED = 405;
const PAYLOAD_TOO_LARGE = 413;
const BAD_GATEWAY = 502;
const LOOP_DETECTED = 508;
const NO_CONTENT = 204;
const NOT_MODIFIED = 304;

interface Call {
	init: RequestInit;
	url: string;
}

/** A stand-in for the auth API that records what reached it. */
const upstream = (
	answer: () => Response = () => Response.json({ ok: true })
) => {
	const calls: Call[] = [];
	const fake = ((input: URL | RequestInfo, init?: RequestInit) => {
		calls.push({ init: init ?? {}, url: String(input) });
		return Promise.resolve(answer());
	}) as typeof fetch;
	return { calls, fetch: fake };
};

const sentHeaders = (call: Call | undefined): Headers =>
	new Headers(call?.init.headers);

const signIn = (
	headers: Record<string, string> = {},
	path = "/api/auth/sign-in/email"
) =>
	new Request(`${WEB}${path}`, {
		body: JSON.stringify({ email: "a@example.test", password: "p" }),
		headers: { "content-type": "application/json", origin: WEB, ...headers },
		method: "POST",
	});

describe("forwarding a call", () => {
	test("a sign in reaches the API with its body, and the cookie comes back for the web host", async () => {
		const api = upstream(() => {
			const headers = new Headers({ "content-type": "application/json" });
			headers.append("set-cookie", SESSION_COOKIE);
			return new Response(JSON.stringify({ token: "t" }), {
				headers,
				status: OK,
			});
		});
		const request = signIn({
			cookie: "theme=dark",
			[CLIENT_IP_HEADER]: "203.0.113.9",
			"x-forwarded-for": "198.51.100.1",
		});
		const response = await forwardAuth(request, {
			clientIpHeader: CLIENT_IP_HEADER,
			fetch: api.fetch,
			upstream: API,
		});

		expect(api.calls).toHaveLength(1);
		const [call] = api.calls;
		expect(call?.url).toBe(`${API}/api/auth/sign-in/email`);
		expect(call?.init.method).toBe("POST");
		expect(call?.init.redirect).toBe("manual");
		expect(new TextDecoder().decode(call?.init.body as Uint8Array)).toBe(
			JSON.stringify({ email: "a@example.test", password: "p" })
		);
		const sent = sentHeaders(call);
		expect(sent.get("origin")).toBe(WEB);
		expect(sent.get("cookie")).toBe("theme=dark");
		expect(sent.get(CLIENT_IP_HEADER)).toBe("203.0.113.9");
		expect(sent.has("x-forwarded-for")).toBe(false);
		expect(sent.has("host")).toBe(false);

		expect(response.status).toBe(OK);
		expect(response.headers.getSetCookie()).toEqual([SESSION_COOKIE]);
		expect(await response.json()).toEqual({ token: "t" });
	});

	test("a GET carries no body", async () => {
		const api = upstream();
		await forwardAuth(new Request(`${WEB}/api/auth/get-session`), {
			fetch: api.fetch,
			upstream: API,
		});
		expect(api.calls[0]?.init.body).toBeUndefined();
		expect(api.calls[0]?.init.method).toBe("GET");
	});

	test("a redirect of the API is handed to the browser, not followed", async () => {
		const api = upstream(
			() =>
				new Response(null, {
					headers: {
						location: `${WEB}/dashboard`,
						"set-cookie": SESSION_COOKIE,
					},
					status: FOUND,
				})
		);
		const response = await forwardAuth(
			new Request(`${WEB}/api/auth/verify-email?token=x`),
			{
				fetch: api.fetch,
				upstream: API,
			}
		);
		expect(response.status).toBe(FOUND);
		expect(response.headers.get("location")).toBe(`${WEB}/dashboard`);
		expect(response.headers.getSetCookie()).toEqual([SESSION_COOKIE]);
	});

	test("the API's refusals pass through with their body", async () => {
		const api = upstream(() =>
			Response.json(
				{
					code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
					message: "User already exists.",
				},
				{ status: 422 }
			)
		);
		const response = await forwardAuth(signIn({}, "/api/auth/sign-up/email"), {
			fetch: api.fetch,
			upstream: API,
		});
		expect(response.status).toBe(422);
		expect(await response.json()).toMatchObject({
			code: "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
		});
	});

	test("paths outside /api/auth/ and other methods never reach the API", async () => {
		const api = upstream();
		const options = { fetch: api.fetch, upstream: API };
		expect(
			(await forwardAuth(new Request(`${WEB}/api/versions`), options)).status
		).toBe(NOT_FOUND);
		expect(
			(
				await forwardAuth(
					new Request(`${WEB}/api/auth/%2e%2e/versions`),
					options
				)
			).status
		).toBe(NOT_FOUND);
		for (const method of ["PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]) {
			// biome-ignore lint/performance/noAwaitInLoops: five calls, order kept for readable failures
			const response = await forwardAuth(
				new Request(`${WEB}/api/auth/get-session`, { method }),
				options
			);
			expect(response.status).toBe(METHOD_NOT_ALLOWED);
			expect(response.headers.get("allow")).toBe("GET, POST");
		}
		expect(api.calls).toHaveLength(0);
	});

	test("a body larger than a sign-in body is refused, with or without a length", async () => {
		const api = upstream();
		const big = "x".repeat(64 * 1024 + 1);
		const declared = new Request(`${WEB}/api/auth/sign-in/email`, {
			body: big,
			headers: { "content-length": String(big.length) },
			method: "POST",
		});
		const streamed = new Request(`${WEB}/api/auth/sign-in/email`, {
			body: new ReadableStream({
				start(controller) {
					controller.enqueue(new TextEncoder().encode(big));
					controller.close();
				},
			}),
			duplex: "half",
			method: "POST",
		} as RequestInit);
		for (const request of [declared, streamed]) {
			// biome-ignore lint/performance/noAwaitInLoops: two calls, order kept for readable failures
			const response = await forwardAuth(request, {
				fetch: api.fetch,
				upstream: API,
			});
			expect(response.status).toBe(PAYLOAD_TOO_LARGE);
		}
		expect(api.calls).toHaveLength(0);
	});

	test("an API that cannot be reached gives 502, and the log gets the path and the error's name only", async () => {
		const down = (() =>
			Promise.reject(
				new Error("connect ECONNREFUSED")
			)) as unknown as typeof fetch;
		const failures: unknown[] = [];
		const response = await forwardAuth(signIn({ cookie: "theme=dark" }), {
			fetch: down,
			onUnreachable: (failure) => failures.push(failure),
			upstream: API,
		});
		expect(response.status).toBe(BAD_GATEWAY);
		expect(response.headers.get("cache-control")).toBe("no-store");
		const body = (await response.json()) as { code: string; message: string };
		expect(body.code).toBe("AUTH_UNREACHABLE");
		expect(failures).toEqual([
			{ cause: "Error", path: "/api/auth/sign-in/email" },
		]);
	});

	test("an API that does not answer in time is given up on", async () => {
		const never = ((_input: URL | RequestInfo, init?: RequestInit) =>
			new Promise((_resolve, reject) => {
				init?.signal?.addEventListener("abort", () =>
					reject(init.signal?.reason)
				);
			})) as unknown as typeof fetch;
		const failures: { cause: string; path: string }[] = [];
		const response = await forwardAuth(
			new Request(`${WEB}/api/auth/get-session`),
			{
				fetch: never,
				onUnreachable: (failure) => failures.push(failure),
				timeoutMs: 20,
				upstream: API,
			}
		);
		expect(response.status).toBe(BAD_GATEWAY);
		expect(failures).toEqual([
			{ cause: "TimeoutError", path: "/api/auth/get-session" },
		]);
	});

	test("an answer that may have no body comes back without one", async () => {
		for (const status of [NO_CONTENT, NOT_MODIFIED]) {
			const api = upstream(() => new Response(null, { status }));
			// biome-ignore lint/performance/noAwaitInLoops: two calls, order kept for readable failures
			const response = await forwardAuth(
				new Request(`${WEB}/api/auth/get-session`),
				{ fetch: api.fetch, upstream: API }
			);
			expect(response.status).toBe(status);
			expect(response.body).toBeNull();
		}
	});

	test("every call passed on is marked, and a marked call is refused instead of passed on again", async () => {
		const api = upstream();
		const options = { fetch: api.fetch, upstream: API };
		await forwardAuth(new Request(`${WEB}/api/auth/get-session`), options);
		expect(sentHeaders(api.calls[0]).get(FORWARD_MARK)).toBe("1");

		const looped = await forwardAuth(
			new Request(`${WEB}/api/auth/get-session`, {
				headers: { [FORWARD_MARK]: "1" },
			}),
			options
		);
		expect(looped.status).toBe(LOOP_DETECTED);
		expect(api.calls).toHaveLength(1);
	});
});

describe("over real HTTP", () => {
	/* A local stand-in for the auth API: answers sign-in with two cookies, and one path with a redirect. */
	const seen: {
		cookie: string | null;
		forwardedFor: string | null;
		host: string | null;
		path: string;
	}[] = [];
	const server = serve({
		fetch(request) {
			const url = new URL(request.url);
			seen.push({
				cookie: request.headers.get("cookie"),
				forwardedFor: request.headers.get("x-forwarded-for"),
				host: request.headers.get("host"),
				path: url.pathname,
			});
			if (url.pathname === "/api/auth/callback/test") {
				return new Response(null, {
					headers: {
						location: `${WEB}/dashboard`,
						"set-cookie": SESSION_COOKIE,
					},
					status: FOUND,
				});
			}
			const headers = new Headers({ "content-type": "application/json" });
			headers.append("set-cookie", SESSION_COOKIE);
			headers.append("set-cookie", OTHER_COOKIE);
			return new Response(JSON.stringify({ path: url.pathname }), { headers });
		},
		hostname: "127.0.0.1",
		port: 0,
	});
	const api = `http://127.0.0.1:${server.port}`;

	afterAll(() => server.stop(true));

	test("both cookies arrive unchanged and the API sees its own host, not the web host", async () => {
		const response = await forwardAuth(
			signIn({ cookie: "theme=dark", "x-forwarded-for": "198.51.100.1" }),
			{ upstream: api }
		);
		expect(response.status).toBe(OK);
		expect(response.headers.getSetCookie()).toEqual([
			SESSION_COOKIE,
			OTHER_COOKIE,
		]);
		expect(await response.json()).toEqual({ path: "/api/auth/sign-in/email" });
		const last = seen.at(-1);
		expect(last?.host).toBe(`127.0.0.1:${server.port}`);
		expect(last?.cookie).toBe("theme=dark");
		expect(last?.forwardedFor).toBeNull();
	});

	test("a redirect comes back as a redirect with its cookie", async () => {
		const response = await forwardAuth(
			new Request(`${WEB}/api/auth/callback/test?code=1`),
			{
				upstream: api,
			}
		);
		expect(response.status).toBe(FOUND);
		expect(response.headers.get("location")).toBe(`${WEB}/dashboard`);
		expect(response.headers.getSetCookie()).toEqual([SESSION_COOKIE]);
	});
});

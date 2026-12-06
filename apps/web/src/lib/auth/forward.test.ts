/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import {
	ANSWER_HEADERS,
	BROWSER_HEADERS,
	downstreamHeaders,
	SESSION_HEADERS,
	upstreamHeaders,
	upstreamUrl,
} from "./forward";
import {
	API,
	CLIENT_IP_HEADER,
	OTHER_COOKIE,
	SESSION_COOKIE,
	WEB,
} from "./forward.fixtures";

/* The parts of the forwarding: where a call goes, what it carries, what comes back. */

describe("where a call goes", () => {
	test("same path and query on the auth API", () => {
		expect(
			upstreamUrl(`${WEB}/api/auth/get-session?disableCookieCache=true`, API)
				?.href
		).toBe(`${API}/api/auth/get-session?disableCookieCache=true`);
		expect(upstreamUrl(`${WEB}/api/auth/sign-in/email`, `${API}/`)?.href).toBe(
			`${API}/api/auth/sign-in/email`
		);
	});

	test("nothing outside /api/auth/ is passed on", () => {
		for (const path of [
			"/api/versions",
			"/api/authx/get-session",
			"/api/auth",
			"/api/auth/../versions",
			"/api/auth/%2e%2e/versions",
			"/api/auth/..%2fversions",
			"/api/auth/a/%2E%2E/%2E%2E/versions",
			"/api/auth//evil.example/get-session",
			"/api/auth/\\evil.example",
			"/api/auth/%5cevil.example",
			"/",
		]) {
			expect(upstreamUrl(`${WEB}${path}`, API)).toBeNull();
		}
		// A dot segment that stays inside is resolved before it is sent.
		expect(upstreamUrl(`${WEB}/api/auth/./get-session`, API)?.pathname).toBe(
			"/api/auth/get-session"
		);
	});

	test("the request cannot choose another host", () => {
		// The host the request came in on is not used at all.
		expect(
			upstreamUrl("https://evil.example/api/auth/get-session", API)?.href
		).toBe(`${API}/api/auth/get-session`);
		// A host written into the path or the query stays path and query.
		expect(
			upstreamUrl(`${WEB}/api/auth/@evil.example/get-session`, API)?.href
		).toBe(`${API}/api/auth/@evil.example/get-session`);
		expect(
			upstreamUrl(`${WEB}/api/auth/get-session?next=https://evil.example`, API)
				?.href
		).toBe(`${API}/api/auth/get-session?next=https://evil.example`);
		// An encoded separator is refused outright.
		expect(
			upstreamUrl(`${WEB}/api/auth/http:%2f%2fevil.example`, API)
		).toBeNull();
	});
});

describe("what a call carries", () => {
	test("only the headers the auth API reads", () => {
		const incoming = new Headers({
			accept: "application/json",
			authorization: "Bearer x",
			"cf-connecting-ip": "203.0.113.9",
			cookie: "better-auth.session_token=abc",
			forwarded: "for=203.0.113.9",
			host: "web.example",
			origin: WEB,
			referer: `${WEB}/login`,
			"sec-fetch-mode": "cors",
			"sec-fetch-site": "same-origin",
			"user-agent": "test-agent",
			"x-forwarded-for": "203.0.113.9",
			"x-forwarded-host": "evil.example",
			"x-forwarded-proto": "https",
			"x-real-ip": "203.0.113.9",
		});
		const sent = upstreamHeaders(incoming, BROWSER_HEADERS);
		expect([...sent.keys()].sort()).toEqual([
			"accept",
			"cookie",
			"origin",
			"referer",
			"sec-fetch-mode",
			"sec-fetch-site",
			"user-agent",
		]);
		expect(sent.get("origin")).toBe(WEB);
		expect(sent.get("cookie")).toBe("better-auth.session_token=abc");
	});

	test("a server component sends the cookie and the browser name only", () => {
		const sent = upstreamHeaders(
			new Headers({
				accept: "text/html",
				cookie: "better-auth.session_token=abc",
				origin: WEB,
				"user-agent": "test-agent",
				"x-forwarded-for": "203.0.113.9",
			}),
			SESSION_HEADERS
		);
		expect([...sent.keys()].sort()).toEqual(["cookie", "user-agent"]);
	});

	test("the visitor address goes on only from the configured header, as one IP", () => {
		const from = (headers: Record<string, string>, name?: string) =>
			upstreamHeaders(new Headers(headers), BROWSER_HEADERS, name);

		expect(
			from({ [CLIENT_IP_HEADER]: "203.0.113.9" }, CLIENT_IP_HEADER).get(
				CLIENT_IP_HEADER
			)
		).toBe("203.0.113.9");
		expect(
			from({ [CLIENT_IP_HEADER]: " 2001:db8::7 " }, CLIENT_IP_HEADER).get(
				CLIENT_IP_HEADER
			)
		).toBe("2001:db8::7");
		for (const bad of [
			"203.0.113.9, 10.0.0.1",
			"203.0.113.9:443",
			"unknown",
			"",
			"1.2.3",
		]) {
			expect(
				from({ [CLIENT_IP_HEADER]: bad }, CLIENT_IP_HEADER).has(
					CLIENT_IP_HEADER
				)
			).toBe(false);
		}
		// Not configured: a header of that name from the client is dropped.
		expect(
			from({ [CLIENT_IP_HEADER]: "203.0.113.9" }).has(CLIENT_IP_HEADER)
		).toBe(false);
		// Configured, but the proxy sent none: forged forwarding headers do not fill in.
		const forged = from(
			{ "x-forwarded-for": "198.51.100.1", "x-real-ip": "198.51.100.1" },
			CLIENT_IP_HEADER
		);
		expect([...forged.keys()]).toEqual([]);
	});
});

describe("what comes back", () => {
	test("Set-Cookie is passed through unchanged, one header per cookie", () => {
		const answer = new Headers({ "content-type": "application/json" });
		answer.append("set-cookie", SESSION_COOKIE);
		answer.append("set-cookie", OTHER_COOKIE);
		expect(downstreamHeaders(answer).getSetCookie()).toEqual([
			SESSION_COOKIE,
			OTHER_COOKIE,
		]);
	});

	test("nothing is added to a cookie: one without a Domain stays without", () => {
		const answer = new Headers();
		answer.append("set-cookie", SESSION_COOKIE);
		const [cookie] = downstreamHeaders(answer).getSetCookie();
		expect(cookie?.toLowerCase()).not.toContain("domain=");
	});

	test("only the named headers come back: hop headers, CORS grants and a proxy's own stay behind", () => {
		const sent = downstreamHeaders(
			new Headers({
				"access-control-allow-credentials": "true",
				"access-control-allow-origin": WEB,
				"alt-svc": 'h3=":443"',
				connection: "keep-alive",
				"content-encoding": "gzip",
				"content-length": "11",
				"content-type": "application/json",
				location: `${WEB}/dashboard`,
				pragma: "no-cache",
				"retry-after": "7",
				server: "proxy",
				"strict-transport-security": "max-age=1",
				"transfer-encoding": "chunked",
				"x-powered-by": "api",
				"x-retry-after": "7",
			})
		);
		expect([...sent.keys()].sort()).toEqual([
			"cache-control",
			"content-type",
			"location",
			"pragma",
			"retry-after",
			"x-retry-after",
		]);
		expect([...ANSWER_HEADERS]).not.toContain("set-cookie");
	});

	test("an answer without a caching rule is no-store; a stated rule is kept", () => {
		expect(downstreamHeaders(new Headers()).get("cache-control")).toBe(
			"no-store"
		);
		expect(
			downstreamHeaders(
				new Headers({ "cache-control": "private, max-age=5" })
			).get("cache-control")
		).toBe("private, max-age=5");
	});
});

import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { join } from "node:path";

import robots from "../app/robots";
import {
	ACCOUNT_PAGES,
	ACCOUNT_ROUTES,
	accountPagesToSkip,
	accountRedirects,
	RETIRED_DESTINATION,
} from "./account-routes";
import { ACCOUNTS_ENABLED } from "./features";

const APP = join(import.meta.dir, "..", "app");

describe("account addresses", () => {
	test("while off, sign in, profile, checkout and the auth calls redirect permanently to the map", () => {
		const redirects = accountRedirects(false);
		expect(redirects.map((redirect) => redirect.source)).toEqual([
			"/login",
			"/dashboard",
			"/success",
			"/pricing",
			"/billing",
			"/api/auth/:path*",
		]);
		for (const redirect of redirects) {
			expect(redirect.permanent).toBe(true);
			expect(redirect.destination).toBe(RETIRED_DESTINATION);
		}
	});

	test("the switch's default is what next.config.ts serves", () => {
		expect(accountRedirects()).toEqual(accountRedirects(ACCOUNTS_ENABLED));
		expect(accountPagesToSkip()).toEqual(accountPagesToSkip(ACCOUNTS_ENABLED));
	});

	test("while on, nothing redirects and robots.txt skips the account pages", () => {
		expect(accountRedirects(true)).toEqual([]);
		expect(accountPagesToSkip(true)).toEqual([...ACCOUNT_PAGES]);
	});

	test("while off, robots.txt names no account page, so crawlers follow the redirect", () => {
		expect(accountPagesToSkip(false)).toEqual([]);
	});

	test("robots.txt as served names no removed page", () => {
		const { rules } = robots();
		const disallow = [rules].flat().flatMap((rule) => rule.disallow ?? []);
		for (const { source } of accountRedirects()) {
			expect(disallow).not.toContain(source);
		}
		expect(disallow).toContain("/api/");
	});

	test("every account page still exists behind the switch, and the map is a real page", () => {
		for (const page of ACCOUNT_PAGES) {
			expect(existsSync(join(APP, page.slice(1), "page.tsx"))).toBe(true);
		}
		expect(existsSync(join(APP, "api", "auth", "[...all]", "route.ts"))).toBe(
			true
		);
		expect(ACCOUNT_ROUTES).toContain("/api/auth/:path*");
		expect(RETIRED_DESTINATION).toBe("/");
		expect(existsSync(join(APP, "page.tsx"))).toBe(true);
	});
});

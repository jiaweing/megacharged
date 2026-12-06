/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { API } from "./forward.fixtures";
import { upstreamOrigin } from "./upstream";

/* Example hosts, not real deployments. */
const PUBLIC_API = "https://api.example";

describe("where server code reaches the auth API", () => {
	test("the direct address inside the deployment comes first", () => {
		expect(upstreamOrigin(API, PUBLIC_API)).toBe(API);
	});

	test("without one, or with a blank one, the public address is used", () => {
		expect(upstreamOrigin(undefined, PUBLIC_API)).toBe(PUBLIC_API);
		expect(upstreamOrigin("", PUBLIC_API)).toBe(PUBLIC_API);
		expect(upstreamOrigin("  ", PUBLIC_API)).toBe(PUBLIC_API);
	});

	test("only the origin counts: a trailing slash, a path and a query are left out", () => {
		expect(upstreamOrigin(`${API}/`, PUBLIC_API)).toBe(API);
		expect(upstreamOrigin(`${API}/v2/api?x=1`, PUBLIC_API)).toBe(API);
		expect(upstreamOrigin(undefined, `${PUBLIC_API}/base/`)).toBe(PUBLIC_API);
	});

	test("no usable address at all is an error, not a call to somewhere else", () => {
		expect(() => upstreamOrigin(undefined, "")).toThrow();
		expect(() => upstreamOrigin("api.internal", PUBLIC_API)).toThrow();
		expect(() => upstreamOrigin("api:3000", PUBLIC_API)).toThrow(
			"not an http or https address"
		);
		expect(() => upstreamOrigin("file:///etc/hosts", PUBLIC_API)).toThrow(
			"not an http or https address"
		);
	});
});

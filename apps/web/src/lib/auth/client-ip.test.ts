/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { clientIpOf, parseClientIpHeader } from "./client-ip";

describe("CLIENT_IP_HEADER", () => {
	test("unset or blank means no header is trusted", () => {
		expect(parseClientIpHeader(undefined)).toBeUndefined();
		expect(parseClientIpHeader("")).toBeUndefined();
		expect(parseClientIpHeader("   ")).toBeUndefined();
	});

	test("a header name is read in lower case", () => {
		expect(parseClientIpHeader(" X-Test-Client-IP ")).toBe("x-test-client-ip");
	});

	test("a value that cannot be a header name throws", () => {
		for (const bad of ["x test", "x-test:1", "x-test,x-other", "x\ntest"]) {
			expect(() => parseClientIpHeader(bad)).toThrow("not a header name");
		}
	});
});

describe("the visitor address", () => {
	const NAME = "x-test-client-ip";
	const read = (value: string) =>
		clientIpOf(new Headers({ [NAME]: value }), NAME);

	test("one IPv4 or IPv6 literal is taken as it is", () => {
		expect(read("203.0.113.9")).toBe("203.0.113.9");
		expect(read("2001:db8::7")).toBe("2001:db8::7");
	});

	test("lists, ports and other text give nothing", () => {
		for (const bad of [
			"203.0.113.9, 10.0.0.1",
			"203.0.113.9:443",
			"[2001:db8::7]",
			"unknown",
			"999.1.1.1",
		]) {
			expect(read(bad)).toBeUndefined();
		}
	});

	test("nothing without a configured header, and no other header is read", () => {
		const headers = new Headers({
			"x-forwarded-for": "203.0.113.9",
			"x-real-ip": "203.0.113.9",
		});
		expect(clientIpOf(headers, undefined)).toBeUndefined();
		expect(clientIpOf(headers, NAME)).toBeUndefined();
	});
});

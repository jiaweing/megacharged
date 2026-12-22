/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { isPhoneAgent } from "./phone-agent";

describe("isPhoneAgent", () => {
	test("knows phones", () => {
		expect(
			isPhoneAgent(
				"Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36"
			)
		).toBe(true);
		expect(
			isPhoneAgent(
				"Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1"
			)
		).toBe(true);
	});

	test("leaves tablets, computers and the unknown with both layouts", () => {
		for (const agent of [
			"Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1",
			"Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
			"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
			"",
			null,
		]) {
			expect(isPhoneAgent(agent)).toBe(false);
		}
	});
});

/// <reference types="bun" />
import { describe, expect, test } from "bun:test";

import { authErrorMessage } from "./error-message";

describe("the line a form shows for a refused call", () => {
	test("an address that already exists gets clear words, whatever the API's wording", () => {
		for (const code of [
			"USER_ALREADY_EXISTS",
			"USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL",
		]) {
			expect(
				authErrorMessage({ code, message: "User already exists.", status: 422 })
			).toBe("An account with this email already exists. Sign in instead.");
		}
	});

	test("too many attempts says to wait", () => {
		expect(
			authErrorMessage({ message: "Too many requests.", status: 429 })
		).toContain("Wait");
	});

	test("other refusals show the API's message", () => {
		expect(
			authErrorMessage({
				code: "INVALID_EMAIL_OR_PASSWORD",
				message: "Invalid email or password",
				status: 401,
			})
		).toBe("Invalid email or password");
	});

	test("a failure on our side never shows the server's own message", () => {
		for (const status of [500, 502, 503]) {
			const line = authErrorMessage({
				message: "Polar customer creation failed. Error: 401",
				status,
				statusText: "Internal Server Error",
			});
			expect(line).toBe(
				"Something went wrong on our side. Try again in a moment."
			);
		}
	});

	test("it is never empty", () => {
		expect(authErrorMessage({ statusText: "Unprocessable Entity" })).toBe(
			"Unprocessable Entity"
		);
		for (const error of [
			{},
			{ message: "" },
			{ message: "  ", statusText: "" },
			{ status: 422 },
		]) {
			expect(authErrorMessage(error).length).toBeGreaterThan(0);
		}
	});
});

import { ENV } from "@/env";

/**
 * The game API's address from the environment. Import it as "#env-address"
 * (package.json "imports"): browser bundles then get ./env-address.browser.ts
 * and leave the environment loader, 40 KB they never use, on the server.
 */
export const envAddress = (): string | undefined => {
	try {
		return ENV.NEXT_PUBLIC_SERVER_URL as string | undefined;
	} catch {
		// No environment here, such as a test without one.
	}
};

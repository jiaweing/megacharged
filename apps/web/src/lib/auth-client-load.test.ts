/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";

/*
 * The browser auth client (lib/auth-client.ts) reads its settings as it loads
 * and throws in a browser that has a `Deno` global without `Deno.env`. Loaded
 * with the top bar, it put the error screen over whole pages (issue #40). So
 * only the account pages may load it up front; every other page reaches it,
 * if at all, through a dynamic import that can fail on its own.
 */

const SRC = join(import.meta.dir, "..");
const APP = join(SRC, "app");
const AUTH_CLIENT = join(SRC, "lib", "auth-client.ts");

/** App folders that are account pages and may load the auth client. */
const ACCOUNT_DIRS = ["dashboard", "login", "success"].map((dir) =>
	join(APP, dir)
);

/** Static `import`/`export ... from "x"` specifiers, leaving out type-only ones. */
const STATIC_FROM =
	/^\s*(?:import|export)\s+(?!type\s)[^;]*?\bfrom\s+["']([^"']+)["']/gm;
const BARE_IMPORT = /^\s*import\s+["']([^"']+)["']/gm;

const EXTENSIONS = [".ts", ".tsx", "/index.ts", "/index.tsx"];
const SOURCE_FILE = /\.tsx?$/;

/** The file a specifier names inside this app, or null for packages. */
function resolveLocal(from: string, specifier: string): string | null {
	let base: string;
	if (specifier.startsWith("@/")) {
		base = join(SRC, specifier.slice(2));
	} else if (specifier.startsWith(".")) {
		base = resolve(dirname(from), specifier);
	} else {
		return null;
	}
	if (existsSync(base) && SOURCE_FILE.test(base)) {
		return base;
	}
	for (const extension of EXTENSIONS) {
		if (existsSync(base + extension)) {
			return base + extension;
		}
	}
	return null;
}

function staticImports(file: string): string[] {
	const text = readFileSync(file, "utf8");
	const specifiers = [
		...[...text.matchAll(STATIC_FROM)].map((match) => match[1] ?? ""),
		...[...text.matchAll(BARE_IMPORT)].map((match) => match[1] ?? ""),
	];
	return specifiers
		.map((specifier) => resolveLocal(file, specifier))
		.filter((path): path is string => path !== null);
}

/** The chain of static imports from `entry` to the auth client, if any. */
function pathToAuthClient(entry: string): string[] | null {
	const seen = new Set<string>([entry]);
	const queue: string[][] = [[entry]];
	while (queue.length > 0) {
		const chain = queue.shift() ?? [];
		const file = chain.at(-1) ?? "";
		if (file === AUTH_CLIENT) {
			return chain;
		}
		for (const next of staticImports(file)) {
			if (!seen.has(next)) {
				seen.add(next);
				queue.push([...chain, next]);
			}
		}
	}
	return null;
}

const ENTRY = /^(page|layout|error|global-error|not-found|template)\.tsx$/;

const ENTRIES = readdirSync(APP, { recursive: true, withFileTypes: true })
	.filter((entry) => entry.isFile() && ENTRY.test(entry.name))
	.map((entry) => join(entry.parentPath, entry.name))
	.filter((path) => !ACCOUNT_DIRS.some((dir) => path.startsWith(dir)));

const name = (path: string) => relative(SRC, path).replaceAll("\\", "/");

describe("the auth client stays off the reader's pages", () => {
	test("there are pages to check", () => {
		expect(ENTRIES.map(name)).toContain("app/db/[kind]/[slug]/page.tsx");
		expect(ENTRIES.map(name)).toContain("app/layout.tsx");
	});

	test("the walk finds the auth client from an account page", () => {
		const login = pathToAuthClient(join(APP, "login", "page.tsx"));
		expect(login?.map(name).at(-1)).toBe("lib/auth-client.ts");
	});

	test.each(ENTRIES.map(name))("%s loads no auth client up front", (entry) => {
		const chain = pathToAuthClient(join(SRC, entry));
		expect(chain?.map(name) ?? null).toBeNull();
	});
});

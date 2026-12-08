import { fileURLToPath } from "node:url";

import { build, gzipSync, serve } from "bun";

/**
 * Test harness for the record components, outside the site's routes:
 *   bun apps/web/test/record-harness/server.ts
 * Serves the harness page (entry.tsx, bundled for production) with the
 * site's own stylesheet, taken from a running `next dev` (HARNESS_WEB,
 * default http://localhost:3163), and passes /api to the game API
 * (HARNESS_API, default http://127.0.0.1:3164), so records, stills and
 * models are real. Port: HARNESS_PORT (3165).
 */

const WEB = process.env.HARNESS_WEB ?? "http://localhost:3163";
const API = process.env.HARNESS_API ?? "http://127.0.0.1:3164";
const PORT = Number(process.env.HARNESS_PORT ?? "3165");
const ENTRY = fileURLToPath(new URL("./entry.tsx", import.meta.url));
const STYLESHEET = /<link rel="stylesheet" href="([^"]+)"/g;
const TEXT_TYPE = /^(text\/|application\/(json|javascript))/;
const ENV_MODULE = /^@\/env$/;
const ANY = /.*/;

const bundle = await build({
	define: { "process.env.NODE_ENV": '"production"' },
	entrypoints: [ENTRY],
	format: "esm",
	minify: true,
	naming: { chunk: "[name]-[hash].js", entry: "harness.js" },
	plugins: [
		{
			// The page has no environment: an empty one makes the API paths
			// relative (lib/asset.ts), and this server passes them on.
			name: "no-environment",
			setup: (builder) => {
				builder.onResolve({ filter: ENV_MODULE }, () => ({
					namespace: "harness-env",
					path: "env",
				}));
				builder.onLoad({ filter: ANY, namespace: "harness-env" }, () => ({
					contents: "export const ENV = {};",
					loader: "js",
				}));
			},
		},
	],
	splitting: true,
	target: "browser",
});
if (!bundle.success) {
	throw new Error(bundle.logs.map(String).join("\n"));
}
const files = new Map(
	bundle.outputs.map((output) => [`/${output.path.replace("./", "")}`, output])
);

/** The site's stylesheets, as next dev links them on a page. */
async function siteStylesheets(): Promise<string[]> {
	const html = await (await fetch(`${WEB}/db`)).text();
	return [...html.matchAll(STYLESHEET)].map((match) => match[1] ?? "");
}

const pageOf = (stylesheets: string[]) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Record components harness</title>
${stylesheets.map((href) => `<link rel="stylesheet" href="${href}">`).join("\n")}
<script type="module" src="/harness.js"></script>
</head>
<body class="antialiased"><div id="harness"></div></body>
</html>`;

/**
 * Text (HTML, JS, CSS, JSON) goes out gzipped when the browser takes it, as
 * a deployed site sends it, so measured transfer sizes are like the real
 * ones; pictures and models go out as they are.
 */
async function send(
	request: Request,
	body: BodyInit | null,
	init: { headers: Headers; status?: number }
): Promise<Response> {
	const type = init.headers.get("content-type") ?? "";
	const accepts = request.headers.get("accept-encoding")?.includes("gzip");
	if (!(accepts && TEXT_TYPE.test(type))) {
		return new Response(body, init);
	}
	const bytes = new Uint8Array(await new Response(body).arrayBuffer());
	init.headers.set("content-encoding", "gzip");
	init.headers.set("vary", "accept-encoding");
	return new Response(gzipSync(bytes), init);
}

/** fetch() has already unpacked the body; its encoding headers no longer hold. */
function pass(request: Request, upstream: Response): Promise<Response> {
	const headers = new Headers(upstream.headers);
	headers.delete("content-encoding");
	headers.delete("content-length");
	return send(request, upstream.body, { headers, status: upstream.status });
}

const page = pageOf(await siteStylesheets());

serve({
	fetch: async (request) => {
		const url = new URL(request.url);
		const output = files.get(url.pathname);
		if (output) {
			return send(request, output, {
				headers: new Headers({ "content-type": "text/javascript" }),
			});
		}
		if (url.pathname.startsWith("/api/")) {
			return pass(request, await fetch(`${API}${url.pathname}${url.search}`));
		}
		if (url.pathname.startsWith("/_next/")) {
			return pass(request, await fetch(`${WEB}${url.pathname}${url.search}`));
		}
		if (url.pathname === "/") {
			return send(request, page, {
				headers: new Headers({ "content-type": "text/html" }),
			});
		}
		return new Response("not found", { status: 404 });
	},
	// Loopback only: the harness passes requests on to the dev API and next dev.
	hostname: "127.0.0.1",
	port: PORT,
});
process.stdout.write(
	`record harness on http://127.0.0.1:${PORT} (web ${WEB}, api ${API})\n`
);

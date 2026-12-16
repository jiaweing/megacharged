/// <reference types="bun" />
import { readdirSync, readFileSync } from "node:fs";
import { SourceMap } from "node:module";
import { join, posix } from "node:path";

/**
 * Turns a stack from the live site, which points into minified files, back
 * into source lines, with the source maps source-lines.sh made:
 *
 *   bun read-stack.ts <folder of maps> < stack.txt
 *
 * The input is a stack, or a whole client-error line of the web server's log.
 */

/** Finds the map of a script by its path under /_next/static. */
export type MapFinder = (script: string) => SourceMap | undefined;

const FRAME =
	/\/_next\/static\/(chunks\/[^\s?:]+\.js)(?:\?[^\s:]*)?:(\d+):(\d+)/;
/** The content hash in a script's name. */
const NAME_HASH = /[-.][0-9a-f]{16}(?=\.js(?:\.map)?$)/;
/** What stands between a function's name and its address: "name (" in Chrome, "name@" elsewhere. */
const BEFORE_ADDRESS = /\s*[(@]?(?:https?:.*)?$/;
/** What webpack puts round a source's path. */
const WEBPACK_SOURCE = /^webpack:\/\/[^/]*\/|\?[0-9a-f]*$/g;

/** Lines shown before and after the one the frame points at. */
const AROUND = 2;
const LINE_MAX = 160;

/**
 * A script's name without its content hash. A build with maps makes the same
 * code as the live one, but adds a line that names the map, so only the
 * hashes differ.
 */
export const plainName = (script: string): string =>
	decodeURIComponent(script).replace(NAME_HASH, "");

/** A webpack source as a path from the repo's root. */
export const sourcePath = (source: string): string =>
	posix.join("apps/web", source.replace(WEBPACK_SOURCE, ""));

/** The source lines round `line` (from 0), the line itself marked. */
function excerpt(content: string, line: number): string[] {
	const first = Math.max(0, line - AROUND);
	return content
		.split("\n")
		.slice(first, line + AROUND + 1)
		.map((text, index) => {
			const at = first + index;
			const mark = at === line ? ">" : " ";
			return `  ${mark} ${String(at + 1).padStart(5)} | ${text.slice(0, LINE_MAX)}`;
		});
}

function readFrame(frame: string, mapOf: MapFinder): string[] {
	const [address, script, line, column] = FRAME.exec(frame) ?? [];
	if (!(address && script)) {
		return [frame];
	}
	const map = mapOf(script);
	const spot = map?.findEntry(Number(line) - 1, Number(column) - 1);
	if (!(map && spot && "originalSource" in spot)) {
		return [`${frame}   (no source map)`];
	}
	const path = sourcePath(spot.originalSource);
	const caller = frame
		.slice(0, frame.indexOf(address))
		.replace(BEFORE_ADDRESS, "");
	const place = `${caller} ${path}:${spot.originalLine + 1}:${spot.originalColumn + 1}`;
	const { sources, sourcesContent } = map.payload;
	const content = sourcesContent?.[sources.indexOf(spot.originalSource)];
	// A library's own lines say little; its name and place are enough.
	return content && !path.includes("node_modules/")
		? [place, ...excerpt(content, spot.originalLine)]
		: [place];
}

/** The stack in the input: a log line's message and stack, else the text itself. */
export function stackOf(input: string): string {
	try {
		const line = JSON.parse(input.slice(input.indexOf("{"))) as {
			message?: string;
			stack?: string;
		};
		return line.stack ?? line.message ?? input;
	} catch {
		return input;
	}
}

export const readStack = (input: string, mapOf: MapFinder): string =>
	stackOf(input)
		.split("\n")
		.flatMap((frame) => readFrame(frame, mapOf))
		.join("\n");

/** Finds maps in a folder with the layout of .next/static. */
export function mapsIn(folder: string): MapFinder {
	const files = new Map(
		readdirSync(folder, { encoding: "utf8", recursive: true })
			.filter((file) => file.endsWith(".js.map"))
			.map((file) => file.replaceAll("\\", "/"))
			.map((file) => [plainName(file).slice(0, -".map".length), file])
	);
	return (script) => {
		const file = files.get(plainName(script));
		return file
			? new SourceMap(JSON.parse(readFileSync(join(folder, file), "utf8")))
			: undefined;
	};
}

if (import.meta.main) {
	const [folder] = process.argv.slice(2);
	if (!folder) {
		throw new Error("usage: bun read-stack.ts <folder of maps> < stack.txt");
	}
	console.log(readStack(readFileSync(0, "utf8"), mapsIn(folder)));
}

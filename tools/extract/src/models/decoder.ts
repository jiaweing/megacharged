import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * The game stores its 3D files as glTF with the JSON part packed into a
 * FlatBuffer ("FLA2" chunk) and the vertex and animation data in Supercell's
 * own "Odin" layout. Turning that back into plain glTF is done by
 * Daniil-SV/Supercell-Flat-Converter, run as a separate Python program like
 * astcenc: it is not part of this repo and never sees anything but the files
 * we hand it. Set it up once:
 *
 *   git clone https://github.com/Daniil-SV/Supercell-Flat-Converter <dir>
 *   git -C <dir> checkout a0ac5f47b8e2088c088b0043f49508611f7bc660
 *   python3 -m venv <venv> && <venv>/bin/pip install binary-reader flatbuffers "numpy<2"
 *
 * "numpy<2": the converter's animation reader relies on NumPy 1 scalar rules.
 * The checkout must be at exactly this commit; decodeFiles refuses any other,
 * so a moved checkout never runs unread code.
 */
export const DECODER_COMMIT = "a0ac5f47b8e2088c088b0043f49508611f7bc660";
export const DECODER_REPO =
	"https://github.com/Daniil-SV/Supercell-Flat-Converter";

const WRAPPER = join(import.meta.dir, "decode_sc_gltf.py");

export interface DecoderTool {
	/** Folder of the converter checkout (holds lib/). */
	dir: string;
	/** Python with the converter's requirements installed. */
	python: string;
}

export interface DecodeResult {
	error?: string;
	file: string;
	ok: boolean;
	/**
	 * What the converter printed while it read the file. Each line, for
	 * example `Unknown format "22" in attribute "a_uv0". Skip...`, is a part
	 * of the file it left out.
	 */
	warnings?: string[];
}

/** One problem of a decode, in the shape of models.json `failures`. */
export interface DecodeProblem {
	error: string;
	item: string;
}

const MAX_LINE = 300;
const MAX_STRAY_LINES = 64;

const isText = (value: unknown): value is string => typeof value === "string";

/** A result line of the wrapper, checked field by field; undefined if not one. */
function resultOf(line: string): DecodeResult | undefined {
	let value: unknown;
	try {
		value = JSON.parse(line);
	} catch {
		return;
	}
	if (typeof value !== "object" || value === null) {
		return;
	}
	const { error, file, ok, warnings } = value as Record<string, unknown>;
	if (!isText(file) || typeof ok !== "boolean") {
		return;
	}
	return {
		file,
		ok,
		...(isText(error) ? { error: error.slice(0, MAX_LINE) } : {}),
		...(Array.isArray(warnings)
			? { warnings: warnings.filter(isText).map((w) => w.slice(0, MAX_LINE)) }
			: {}),
	};
}

/**
 * Reads the wrapper's standard output: one JSON line per file. Any other
 * line (something printed outside a file's read) is kept as a stray line,
 * so nothing the converter says is dropped.
 */
export function parseDecodeOutput(stdout: string): {
	results: DecodeResult[];
	stray: string[];
} {
	const results: DecodeResult[] = [];
	const stray: string[] = [];
	for (const raw of stdout.split("\n")) {
		const line = raw.trim();
		if (!line) {
			continue;
		}
		const result = line.startsWith("{") ? resultOf(line) : undefined;
		if (result) {
			results.push(result);
		} else if (stray.length < MAX_STRAY_LINES) {
			stray.push(line.slice(0, MAX_LINE));
		}
	}
	return { results, stray };
}

/** Every failed file, every converter warning and every stray line. */
export function decodeProblems(output: {
	results: DecodeResult[];
	stray: string[];
}): DecodeProblem[] {
	return [
		...output.results.flatMap((result) => [
			...(result.ok
				? []
				: [{ error: result.error ?? "failed", item: `decode ${result.file}` }]),
			...(result.warnings ?? []).map((warning) => ({
				error: `converter: ${warning}`,
				item: `decode ${result.file}`,
			})),
		]),
		...output.stray.map((line) => ({
			error: `converter: ${line}`,
			item: "decode",
		})),
	];
}

/** Commit of the checkout, to record in the manifest. */
export function decoderVersion(tool: DecoderTool): string {
	const run = spawnSync("git", ["-C", tool.dir, "rev-parse", "HEAD"], {
		encoding: "utf8",
	});
	return run.status === 0 ? run.stdout.trim() : "unknown";
}

/**
 * Decodes the given files (paths on disk) into `outDir`, one plain glb per
 * input with the same name. `python -I` keeps the input folder off the
 * module path.
 */
export function decodeFiles(
	tool: DecoderTool,
	inputs: string[],
	outDir: string
): { results: DecodeResult[]; stray: string[] } {
	if (!existsSync(join(tool.dir, "lib", "odin.py"))) {
		throw new Error(
			`${tool.dir} is not a Supercell-Flat-Converter checkout (see src/models/decoder.ts)`
		);
	}
	const version = decoderVersion(tool);
	if (version !== DECODER_COMMIT) {
		throw new Error(
			`${tool.dir} is at ${version}, not the pinned commit ${DECODER_COMMIT} (see src/models/decoder.ts)`
		);
	}
	if (inputs.length === 0) {
		return { results: [], stray: [] };
	}
	const run = spawnSync(
		tool.python,
		["-I", WRAPPER, tool.dir, outDir, ...inputs],
		{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 }
	);
	if (run.status !== 0) {
		throw new Error(
			`decoder failed (${run.status ?? run.error?.message}): ${run.stderr}`
		);
	}
	return parseDecodeOutput(run.stdout);
}

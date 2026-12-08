import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { join } from "node:path";

import { decodeProblems, parseDecodeOutput } from "../src/models/decoder";

/*
 * Missing texture coordinates (cause A of the model colours work). The
 * converter skips a_uv0 in vertex format 22 and only prints a line, so a
 * textured part was drawn in one flat colour and the step never said so.
 * decode_sc_gltf.py now reads format 22 (two signed normalised 16 bit
 * numbers) and returns everything the converter prints; decoder.ts turns
 * each printed line into a models.json failure.
 */

const WRAPPER = join(
	import.meta.dir,
	"..",
	"src",
	"models",
	"decode_sc_gltf.py"
);

/*
 * Real bytes of beetle_vault_rig_highres.glb (14.4.0), the bell of Alarm
 * Bell: its second vertex block (stride 8: a_normal format 12 at 0, a_uv0
 * format 22 at 4), the first six vertices. The first normal is the second
 * one repeated (the dump started at the texture coordinates).
 */
const VAULT_VERTICES = [
	"00ff8100097d3753",
	"00ff8100d87c1366",
	"a2ffab004f7d0f66",
	"81fe0100b57c3a53",
	"81fe0100557c1466",
	"b0fe6200567c3b53",
].join("");
const VAULT_UVS = [
	[0x7d_09, 0x53_37],
	[0x7c_d8, 0x66_13],
	[0x7d_4f, 0x66_0f],
	[0x7c_b5, 0x53_3a],
	[0x7c_55, 0x66_14],
	[0x7c_56, 0x53_3b],
].map(([u, v]) => [(u as number) / 32_767, (v as number) / 32_767]);

/** A Python 3 to run the wrapper's own functions (no converter is loaded). */
const PYTHON = [process.env.MOCODB_TEST_PYTHON, "python3", "python"]
	.filter((name): name is string => Boolean(name))
	.find(
		(name) =>
			spawnSync(name, [
				"-I",
				"-c",
				"import sys; assert sys.version_info >= (3, 10)",
			]).status === 0
	);

/** Runs `packed_uvs` of the wrapper; floats it returns, or the error text. */
function packedUvs(
	hex: string,
	offset: number,
	stride: number,
	attributeOffset: number,
	count: number
): number[] | string {
	const script = [
		"import importlib.util, json, struct, sys",
		"spec = importlib.util.spec_from_file_location('wrapper', sys.argv[1])",
		"wrapper = importlib.util.module_from_spec(spec)",
		"spec.loader.exec_module(wrapper)",
		"args = [int(a) for a in sys.argv[3:]]",
		"try:",
		"    out = wrapper.packed_uvs(bytes.fromhex(sys.argv[2]), *args)",
		"    print(json.dumps(list(struct.unpack(f'<{len(out) // 4}f', out))))",
		"except ValueError as error:",
		"    print(json.dumps(str(error)))",
	].join("\n");
	const run = spawnSync(
		PYTHON as string,
		[
			// -B: no __pycache__ next to the wrapper.
			"-I",
			"-B",
			"-c",
			script,
			WRAPPER,
			hex,
			...[offset, stride, attributeOffset, count].map(String),
		],
		{ encoding: "utf8" }
	);
	if (run.status !== 0) {
		throw new Error(run.stderr);
	}
	return JSON.parse(run.stdout) as number[] | string;
}

describe.skipIf(!PYTHON)("decode_sc_gltf.py packed texture coordinates", () => {
	test("format 22 reads as signed normalised shorts, one float pair a vertex", () => {
		const floats = packedUvs(VAULT_VERTICES, 0, 8, 4, 6);
		expect(Array.isArray(floats)).toBe(true);
		const flat = floats as number[];
		expect(flat).toHaveLength(VAULT_UVS.length * 2);
		for (const [index, [u, v]] of VAULT_UVS.entries()) {
			expect(flat[index * 2]).toBeCloseTo(u as number, 5);
			expect(flat[index * 2 + 1]).toBeCloseTo(v as number, 5);
		}
	});

	test("-32768 and -32767 both read as -1, as GL and Vulkan clamp them", () => {
		expect(packedUvs("0000000000800180", 0, 8, 4, 1)).toEqual([-1, -1]);
	});

	test("a descriptor that runs past the vertex buffer fails, it is never read", () => {
		expect(packedUvs(VAULT_VERTICES, 0, 8, 4, 7)).toContain("run past");
		expect(packedUvs(VAULT_VERTICES, 4, 8, 4, 6)).toContain("run past");
		expect(packedUvs(VAULT_VERTICES, 0, 8, 6, 2)).toContain("bad packed uv");
		expect(packedUvs(VAULT_VERTICES, 0, 2, 0, 2)).toContain("bad packed uv");
	});
});

describe("decoder output", () => {
	test("a converter skip line becomes a failure of the file it was printed for", () => {
		const output = parseDecodeOutput(
			[
				'{"file": "beetle_vault_rig_highres.glb", "ok": true, "warnings": ["Unknown format \\"23\\" in attribute \\"a_uv0\\". Skip..."]}',
				'{"file": "beetle_vault_idle_a.glb", "ok": true}',
				"",
			].join("\n")
		);
		expect(output.results.map((result) => result.file)).toEqual([
			"beetle_vault_rig_highres.glb",
			"beetle_vault_idle_a.glb",
		]);
		expect(decodeProblems(output)).toEqual([
			{
				error: 'converter: Unknown format "23" in attribute "a_uv0". Skip...',
				item: "decode beetle_vault_rig_highres.glb",
			},
		]);
	});

	test("a line printed outside a file's result (the c80b365 wrapper's form) is kept", () => {
		// Real lines of the 14.4.0 decode with the c80b365 wrapper.
		const output = parseDecodeOutput(
			[
				'{"file": "beetle_battlewagon_rig_highres.glb", "ok": true}',
				'Unknown format "22" in attribute "a_uv0". Skip...',
				'{"file": "beetle_boss_burrower_rig_highres.glb", "ok": true}',
			].join("\n")
		);
		expect(decodeProblems(output)).toEqual([
			{
				error: 'converter: Unknown format "22" in attribute "a_uv0". Skip...',
				item: "decode",
			},
		]);
	});

	test("a failed file is a failure; a line that is not a result is never trusted as one", () => {
		const output = parseDecodeOutput(
			[
				'{"file": "a.glb", "ok": false, "error": "KeyError: \'meshes\'"}',
				'{"file": 3, "ok": true}',
				"{not json",
			].join("\n")
		);
		expect(output.results).toEqual([
			{ error: "KeyError: 'meshes'", file: "a.glb", ok: false },
		]);
		expect(decodeProblems(output)).toEqual([
			{ error: "KeyError: 'meshes'", item: "decode a.glb" },
			{ error: 'converter: {"file": 3, "ok": true}', item: "decode" },
			{ error: "converter: {not json", item: "decode" },
		]);
	});
});

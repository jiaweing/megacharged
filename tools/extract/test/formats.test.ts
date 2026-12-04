import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { readSigningCertificates } from "../src/apk-signature";
import { ByteReader } from "../src/byte-reader";
import { parseCsv, parseLocalization, parseTable } from "../src/csv";
import { crc32, encodePng } from "../src/png";
import { isScLzma, unpackScFile } from "../src/sc-file";
import { ZipFile } from "../src/zip";
import {
	buildSigningBlock,
	buildZip,
	encodeString,
	encodeVint,
	fixture,
	tempDir,
	writeTemp,
} from "./helpers";

describe("VInt and strings", () => {
	test("round trips small, large and negative numbers", () => {
		const values = [0, 1, 63, 64, 184, 8191, 2_850_816, 17_694_720, -48, -1];
		const bytes = new Uint8Array(values.flatMap(encodeVint));
		const reader = new ByteReader(bytes);
		expect(values.map(() => reader.vint())).toEqual(values);
	});

	test("reads the Supercell size encoding seen in map headers", () => {
		expect(new ByteReader(new Uint8Array([0xb8, 0x02])).vint()).toBe(184);
		expect(new ByteReader(new Uint8Array([0x80, 0x02])).vint()).toBe(128);
	});

	test("reads big-endian length prefixed strings", () => {
		const reader = new ByteReader(
			new Uint8Array([...encodeString("pf_viewpoint"), ...encodeString("")])
		);
		expect(reader.string()).toBe("pf_viewpoint");
		expect(reader.string()).toBe("");
	});
});

describe("Supercell LZMA", () => {
	test("unpacks to the same bytes as the source file", () => {
		const packed = readFileSync(fixture("table.csv.lzma"));
		const plain = readFileSync(fixture("table.csv"));
		expect(isScLzma(packed)).toBe(true);
		expect(Buffer.from(unpackScFile(packed)).equals(plain)).toBe(true);
	});

	test("passes plain files through", () => {
		const plain = new TextEncoder().encode("TID,EN\n");
		expect(unpackScFile(plain)).toBe(plain);
	});
});

describe("CSV", () => {
	test("handles quotes, doubled quotes and CRLF", () => {
		expect(parseCsv('a,"b,c","say ""hi"""\r\n1,2,3\n')).toEqual([
			["a", "b,c", 'say "hi"'],
			["1", "2", "3"],
		]);
	});

	test("types cells and groups continuation rows under the named entry", () => {
		const text =
			"Name,Level,Boss,Note\nstring,int,boolean,string\nJuggler,10,true,big\n,11,,\nDrog,1,,\n";
		const table = parseTable(text);
		expect(table).toHaveLength(2);
		expect(table[0]).toEqual({
			name: "Juggler",
			rows: [
				{ Boss: true, Level: 10, Name: "Juggler", Note: "big" },
				{ Level: 11 },
			],
		});
		expect(table[1]?.rows[0]).toEqual({ Level: 1, Name: "Drog" });
	});

	test("reads localisation tables by key", () => {
		const texts = parseLocalization(
			'TID,EN\nstring,string\nTID_A,Hello\nTID_B,"One, two"\n'
		);
		expect(texts.get("TID_A")).toBe("Hello");
		expect(texts.get("TID_B")).toBe("One, two");
	});
});

describe("zip and signing block", () => {
	test("reads stored and deflated entries", () => {
		const dir = tempDir();
		const data = new TextEncoder().encode("hello hello hello hello");
		const path = writeTemp(
			dir,
			"a.zip",
			buildZip([
				{ data, name: "assets/a.txt" },
				{ data, deflate: true, name: "assets/b.txt" },
			])
		);
		const zip = ZipFile.open(path);
		expect([...zip.entries.keys()]).toEqual(["assets/a.txt", "assets/b.txt"]);
		expect(new TextDecoder().decode(zip.read("assets/b.txt"))).toBe(
			"hello hello hello hello"
		);
		expect(readSigningCertificates(zip)).toEqual([]);
		zip.close();
	});

	test("reads the v2 signer certificate digest", () => {
		const dir = tempDir();
		const der = readFileSync(fixture("fixture-cert.der"));
		const apk = buildZip(
			[{ data: new Uint8Array([1, 2, 3]), name: "AndroidManifest.xml" }],
			buildSigningBlock(der)
		);
		const zip = ZipFile.open(writeTemp(dir, "signed.apk", apk));
		const [certificate] = readSigningCertificates(zip);
		zip.close();
		expect(certificate?.scheme).toBe("v2");
		expect(certificate?.subject).toContain("CN=Fixture");
		expect(certificate?.sha256).toBe(
			"13:2C:40:D0:90:A1:AE:48:B7:71:29:6D:46:71:23:12:DB:93:11:5F:3B:3D:95:BB:09:DC:8F:3A:2F:D4:2F:22"
		);
	});
});

describe("PNG", () => {
	test("uses the standard CRC-32", () => {
		expect(crc32(new TextEncoder().encode("IEND"))).toBe(0xae_42_60_82);
	});

	test("writes a valid header for the image size", () => {
		const png = encodePng(
			2,
			1,
			new Uint8Array([255, 0, 0, 255, 0, 255, 0, 255])
		);
		const view = new DataView(png.buffer);
		expect([...png.subarray(1, 4)]).toEqual([0x50, 0x4e, 0x47]);
		expect(view.getUint32(16)).toBe(2);
		expect(view.getUint32(20)).toBe(1);
	});
});

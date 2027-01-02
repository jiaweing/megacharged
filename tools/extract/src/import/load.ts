import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import type { CellValue, CsvRow, TableEntry } from "../csv";
import type { ExtractManifest } from "../extract";
import type { MapPrefab, MarkerLayer } from "../map-bin";
import type { ZonePlacement } from "../map-zones";
import { isPathPart } from "./names";

export interface ExtractedMap {
	height: number;
	markerLayers: MarkerLayer[];
	name: string;
	prefabs: MapPrefab[];
	scripts: unknown[];
	width: number;
	zoneNames: string[];
	zones: ZonePlacement[];
}

export interface WorldFile {
	campaignId?: number;
	code: number;
	debugOnly?: boolean;
	disabled?: boolean;
	name?: string;
	openAreas?: {
		code: number;
		scene: string;
		map: string;
		width: number;
		height: number;
		worldX: number;
		worldY: number;
	}[];
	teleportNetworks?: { code: number; name: string; type: string }[];
}

/** A table indexed by entry name. */
export class Table {
	readonly entries: TableEntry[];
	private readonly byName: Map<string, TableEntry>;

	constructor(entries: TableEntry[]) {
		this.entries = entries;
		this.byName = new Map(entries.map((entry) => [entry.name, entry]));
	}

	get(name: string | undefined): TableEntry | undefined {
		return name ? this.byName.get(name) : undefined;
	}

	row(name: string | undefined): CsvRow | undefined {
		return this.get(name)?.rows[0];
	}

	/** Every row of an entry, the named one first; empty when there is none. */
	rows(name: string | undefined): CsvRow[] {
		return this.get(name)?.rows ?? [];
	}
}

const readJson = <T>(path: string): T =>
	JSON.parse(readFileSync(path, "utf8")) as T;

/** Everything `run.ts` wrote for one game version, read lazily. */
/** What the game's text files hold for a text that nobody wrote. */
const EMPTY_TEXT = "<EMPTY>";

export class ExtractedData {
	readonly dir: string;
	readonly manifest: ExtractManifest;
	readonly english: Record<string, string>;
	private readonly tables = new Map<string, Table>();

	constructor(dir: string) {
		this.dir = dir;
		this.manifest = readJson<ExtractManifest>(join(dir, "manifest.json"));
		this.english = readJson<Record<string, string>>(
			join(dir, "localization", "en.json")
		);
	}

	table(name: string): Table {
		let table = this.tables.get(name);
		if (!table) {
			table = new Table(
				readJson<TableEntry[]>(join(this.dir, "tables", `${name}.json`))
			);
			this.tables.set(name, table);
		}
		return table;
	}

	/** A table that older or cut-down data may not have; empty when missing. */
	optionalTable(name: string): Table {
		return existsSync(join(this.dir, "tables", `${name}.json`))
			? this.table(name)
			: new Table([]);
	}

	worlds(): WorldFile[] {
		return this.manifest.worlds.map((name) =>
			readJson<WorldFile>(join(this.dir, "worlds", `${name}.json`))
		);
	}

	/** Parsed map file; not cached, the files are large and each is read a few times at most. */
	map(name: string): ExtractedMap | undefined {
		const path = this.mapPath(name, "json");
		return path ? readJson<ExtractedMap>(path) : undefined;
	}

	mapImage(name: string): Uint8Array | undefined {
		const path = this.mapPath(name, "png");
		return path ? readFileSync(path) : undefined;
	}

	/**
	 * Path of a map's file, or undefined when there is none. Map names come
	 * from table cells, so one that is not a plain file name has no file.
	 */
	private mapPath(name: string, extension: "json" | "png"): string | undefined {
		if (!isPathPart(name)) {
			return;
		}
		const path = join(this.dir, "maps", `${name.toLowerCase()}.${extension}`);
		return existsSync(path) ? path : undefined;
	}

	/**
	 * English text of a TID, or undefined when the key has no English text:
	 * none, a blank one, or the game's own placeholder.
	 */
	text(tid: CellValue | undefined): string | undefined {
		if (typeof tid !== "string" || tid === "") {
			return;
		}
		const value = this.english[tid];
		const plain = value?.trim().toUpperCase();
		return plain && plain !== EMPTY_TEXT ? value : undefined;
	}
}

export const str = (value: CellValue | undefined): string | undefined =>
	typeof value === "string" && value !== "" ? value : undefined;

export const num = (value: CellValue | undefined): number | undefined =>
	typeof value === "number" ? value : undefined;

export type CellValue = string | number | boolean;
export type CsvRow = Record<string, CellValue>;

/** One named entry of a Supercell table; rows after the first have an empty Name. */
export interface TableEntry {
	name: string;
	rows: CsvRow[];
}

/** Reads a quoted field that starts after the opening quote at `start`; returns its text and the index after the closing quote. */
function readQuoted(
	source: string,
	start: number
): { end: number; text: string } {
	let text = "";
	let i = start;
	while (i < source.length) {
		const ch = source[i] as string;
		if (ch !== '"') {
			text += ch;
			i += 1;
		} else if (source[i + 1] === '"') {
			text += '"';
			i += 2;
		} else {
			return { end: i + 1, text };
		}
	}
	return { end: i, text };
}

/** RFC 4180 style parser (quoted fields, doubled quotes, CRLF or LF). */
export function parseCsv(text: string): string[][] {
	const records: string[][] = [];
	let record: string[] = [];
	let field = "";
	let i = 0;
	const source = text.charCodeAt(0) === 0xfe_ff ? text.slice(1) : text;
	const endRecord = () => {
		record.push(field);
		records.push(record);
		record = [];
		field = "";
	};
	while (i < source.length) {
		const ch = source[i] as string;
		i += 1;
		if (ch === '"') {
			const quoted = readQuoted(source, i);
			field += quoted.text;
			i = quoted.end;
		} else if (ch === ",") {
			record.push(field);
			field = "";
		} else if (ch === "\n" || ch === "\r") {
			endRecord();
			if (ch === "\r" && source[i] === "\n") {
				i += 1;
			}
		} else {
			field += ch;
		}
	}
	if (field !== "" || record.length > 0) {
		endRecord();
	}
	return records;
}

const coerce = (raw: string, type: string): CellValue => {
	const kind = type.toLowerCase();
	if (kind === "int" || kind === "float") {
		const value = Number(raw);
		return Number.isFinite(value) ? value : raw;
	}
	if (kind === "boolean") {
		return raw.toLowerCase() === "true";
	}
	return raw;
};

/**
 * Parses a Supercell logic table: row 1 holds column names, row 2 column types.
 * Empty cells are left out of the row objects.
 */
export function parseTable(text: string): TableEntry[] {
	const [header, types, ...data] = parseCsv(text);
	if (!(header && types)) {
		return [];
	}
	const entries: TableEntry[] = [];
	for (const cells of data) {
		if (cells.every((cell) => cell === "")) {
			continue;
		}
		const row: CsvRow = {};
		header.forEach((column, index) => {
			const raw = cells[index] ?? "";
			if (raw !== "" && column !== "") {
				row[column] = coerce(raw, types[index] ?? "string");
			}
		});
		const name = cells[0] ?? "";
		const last = entries.at(-1);
		if (name === "" && last) {
			last.rows.push(row);
		} else {
			entries.push({ name, rows: [row] });
		}
	}
	return entries;
}

/** Localisation table: first column TID, one column per language. */
export function parseLocalization(text: string): Map<string, string> {
	const [header, , ...data] = parseCsv(text);
	const texts = new Map<string, string>();
	if (!header) {
		return texts;
	}
	for (const cells of data) {
		const [key, value] = cells;
		if (key && value !== undefined) {
			texts.set(key, value);
		}
	}
	return texts;
}

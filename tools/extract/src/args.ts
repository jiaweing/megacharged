/** Reads `--name value` pairs; throws with a usage line when one is missing. */
export function requireArgs<const K extends string>(
	argv: string[],
	names: readonly K[],
	usage: string
): Record<K, string> {
	const values = {} as Record<K, string>;
	for (const name of names) {
		const index = argv.indexOf(`--${name}`);
		const value = index >= 0 ? argv[index + 1] : undefined;
		if (!value || value.startsWith("--")) {
			throw new Error(`missing --${name}\nusage: ${usage}`);
		}
		values[name] = value;
	}
	return values;
}

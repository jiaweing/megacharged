import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import {
	BRAKE_NAMES,
	type BrakeName,
	type UpdateCommand,
} from "@mocodb/game-data/update";

import { STILLS_BROWSER_ENV } from "../stills/manifest";
import { GB } from "./disk";
import { UpdateFailure } from "./outcome";

/**
 * Command line and environment of tools/extract/update.ts, parsed in one
 * place. Every value is checked here; nothing else reads process.env.
 */

export type NewRecordsMode = "gate" | "hold";

export interface UpdateConfig {
	accept: BrakeName[];
	apk?: string;
	artDir?: string;
	astcenc?: string;
	command: UpdateCommand;
	databaseUrl?: string;
	dryRun: boolean;
	force: boolean;
	from?: string;
	inbox?: string;
	/** Largest game file `fetch` and `run` download. */
	maxBundleBytes: number;
	/** Largest tarball `import --stdin` and `forced-import` accept. */
	maxTarballBytes: number;
	minFreeBytes: number;
	/** Supercell-Flat-Converter checkout for the models step (model-steps.ts). */
	modelsDecoder?: string;
	/** Python with the converter's requirements. */
	modelsPython?: string;
	newRecords: NewRecordsMode;
	/** Folder for the hand-over files of `extract`. */
	out?: string;
	sha256?: string;
	/** Public GET /api/status, the live version for `fetch` without a database. */
	statusUrl?: string;
	stdin: boolean;
	/** Headless Chromium for the still step (model-steps.ts). */
	stillsBrowser?: string;
	workDir: string;
}

export type Env = Record<string, string | undefined>;

const COMMANDS: readonly UpdateCommand[] = [
	"check",
	"fetch",
	"extract",
	"import",
	"forced-import",
	"run",
];
const MB = 1024 ** 2;
const DEFAULT_MIN_FREE_GB = 10;
const DEFAULT_MAX_TARBALL_MB = 512;
/** The 14.4.0 bundle is 3.9 GB. */
const DEFAULT_MAX_BUNDLE_GB = 8;
/** A SHA-256 as the job takes it: 64 lower-case hex digits. */
export const SHA256_HEX = /^[0-9a-f]{64}$/;

type Flag =
	| "apk"
	| "force"
	| "dry-run"
	| "accept"
	| "from"
	| "sha256"
	| "stdin"
	| "out";
const VALUE_FLAGS = new Set<Flag>(["apk", "accept", "from", "sha256", "out"]);

/** Flags each command takes; anything else is an error. */
const FLAGS: Record<UpdateCommand, readonly Flag[]> = {
	check: ["dry-run"],
	extract: ["apk", "force", "out"],
	fetch: [],
	"forced-import": [],
	import: ["from", "sha256", "stdin", "force", "dry-run", "accept"],
	run: ["apk", "force", "dry-run", "accept"],
};

export const USAGE = [
	"usage: bun tools/extract/update.ts <command> [flags]",
	"  check",
	"  fetch",
	"  extract [--apk <file or folder>] [--force] [--out <folder>]",
	"  import (--from <tarball> | --stdin) --sha256 <hex> [--force] [--dry-run] [--accept <brake>]",
	"  forced-import   (SHA-256 from SSH_ORIGINAL_COMMAND, tarball on stdin)",
	"  run [--apk <file or folder>] [--force] [--dry-run] [--accept <brake>]",
].join("\n");

const fail = (message: string): never => {
	throw new UpdateFailure("failed", `${message}\n${USAGE}`);
};

const number = (env: Env, name: string, fallback: number): number => {
	const raw = env[name];
	if (raw === undefined || raw === "") {
		return fallback;
	}
	const value = Number(raw);
	return Number.isFinite(value) && value > 0
		? value
		: fail(`${name} must be a positive number, not ${raw}`);
};

const newRecordsMode = (raw: string | undefined): NewRecordsMode => {
	if (raw === undefined || raw === "" || raw === "gate") {
		return "gate";
	}
	return raw === "hold"
		? "hold"
		: fail(`MOCODB_UPDATE_NEW_RECORDS must be gate or hold, not ${raw}`);
};

/**
 * The tools of the models and still steps (model-steps.ts), all three or
 * none: without them the job draws no models and stills, as before.
 */
const MODEL_TOOL_ENV = {
	modelsDecoder: "MOCODB_MODELS_DECODER",
	modelsPython: "MOCODB_MODELS_PYTHON",
	stillsBrowser: STILLS_BROWSER_ENV,
} as const;
type ModelToolSetting = keyof typeof MODEL_TOOL_ENV;

function modelToolPaths(env: Env): Pick<UpdateConfig, ModelToolSetting> {
	const entries = Object.entries(MODEL_TOOL_ENV) as [
		ModelToolSetting,
		string,
	][];
	const set = entries.filter(([, name]) => env[name]);
	if (set.length > 0 && set.length < entries.length) {
		const missing = entries
			.filter(([, name]) => !env[name])
			.map(([, name]) => name);
		fail(
			`the models and still steps need ${Object.values(MODEL_TOOL_ENV).join(", ")}; missing ${missing.join(", ")}`
		);
	}
	return Object.fromEntries(
		set.map(([key, name]) => [key, resolve(env[name] as string)])
	);
}

const isCommand = (value: string | undefined): value is UpdateCommand =>
	COMMANDS.includes(value as UpdateCommand);

const isBrake = (value: string): value is BrakeName =>
	BRAKE_NAMES.includes(value as BrakeName);

/** Reads the flags of one command; repeated `--accept` adds up. */
function readFlags(command: UpdateCommand, args: string[]) {
	const values = new Map<Flag, string>();
	const switches = new Set<Flag>();
	const accept: BrakeName[] = [];
	for (let i = 0; i < args.length; i += 1) {
		const arg = args[i] ?? "";
		const flag = arg.slice(2) as Flag;
		if (!(arg.startsWith("--") && FLAGS[command].includes(flag))) {
			fail(`${command} does not take ${arg}`);
		}
		if (!VALUE_FLAGS.has(flag)) {
			switches.add(flag);
			continue;
		}
		const value = args[i + 1];
		if (value === undefined || value.startsWith("--")) {
			fail(`${arg} needs a value`);
		}
		i += 1;
		if (flag === "accept") {
			accept.push(
				isBrake(value as string)
					? (value as BrakeName)
					: fail(`unknown brake ${value}; brakes: ${BRAKE_NAMES.join(", ")}`)
			);
		} else {
			values.set(flag, value as string);
		}
	}
	return { accept, switches, values };
}

export function parseConfig(argv: string[], env: Env): UpdateConfig {
	const [command, ...args] = argv;
	if (!isCommand(command)) {
		return fail(command ? `unknown command ${command}` : "no command");
	}
	if (command === "forced-import" && args.length > 0) {
		throw new UpdateFailure(
			"refused",
			"forced-import takes no arguments; the SHA-256 comes from SSH_ORIGINAL_COMMAND"
		);
	}
	const { accept, switches, values } = readFlags(command, args);
	const sha256 = values.get("sha256");
	if (sha256 !== undefined && !SHA256_HEX.test(sha256)) {
		fail("--sha256 must be 64 lower-case hex digits");
	}
	const stdin = switches.has("stdin");
	if (command === "import" && (stdin === values.has("from") || !sha256)) {
		fail("import needs either --from <tarball> or --stdin, and --sha256");
	}
	const path = (value: string | undefined) =>
		value ? resolve(value) : undefined;
	return {
		accept,
		apk: path(values.get("apk")),
		artDir: path(env.ART_DIR),
		astcenc: path(env.ASTCENC),
		command,
		databaseUrl: env.DATABASE_URL || undefined,
		dryRun: switches.has("dry-run"),
		force: switches.has("force"),
		from: path(values.get("from")),
		inbox: path(env.MOCODB_UPDATE_INBOX),
		maxBundleBytes:
			number(env, "MOCODB_UPDATE_MAX_BUNDLE_GB", DEFAULT_MAX_BUNDLE_GB) * GB,
		maxTarballBytes:
			number(env, "MOCODB_UPDATE_MAX_TARBALL_MB", DEFAULT_MAX_TARBALL_MB) * MB,
		minFreeBytes:
			number(env, "MOCODB_UPDATE_MIN_FREE_GB", DEFAULT_MIN_FREE_GB) * GB,
		...modelToolPaths(env),
		newRecords: newRecordsMode(env.MOCODB_UPDATE_NEW_RECORDS),
		out: path(values.get("out")),
		sha256,
		statusUrl: env.MOCODB_UPDATE_STATUS_URL || undefined,
		stdin,
		workDir: resolve(
			env.MOCODB_UPDATE_WORK_DIR || join(tmpdir(), "mocodb-update")
		),
	};
}

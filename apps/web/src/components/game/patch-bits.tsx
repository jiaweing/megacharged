import type { ChangeCounts, VersionInfo } from "@mocodb/game-data/api";
import { KIND_INFO } from "@mocodb/game-data/kinds";
import { CHANGE_TYPES } from "@mocodb/game-data/records";
import Link from "next/link";
import { CHANGE_LABEL, countTotal, kindCounts } from "@/lib/game/patches";
import { kindHref } from "@/lib/kind-style";

import { KindTile } from "./bits";

/** Breadcrumb back to the patch list, on the navy band. */
export function PatchesCrumb({ version }: { version?: string }) {
	return (
		<nav
			aria-label="Breadcrumb"
			className="mb-6 flex items-center gap-2 font-black font-heading text-sm uppercase tracking-wide"
		>
			<Link className="moco-back" href="/patches">
				Patches
			</Link>
			{version ? (
				<>
					<span aria-hidden="true" className="text-white/40">
						/
					</span>
					<span className="text-white/70">{version}</span>
				</>
			) : null}
		</nav>
	);
}

/** Added, changed and removed counts of a version, or why there are none. */
export function DiffCounts({
	changes,
	previousVersion,
}: {
	changes?: ChangeCounts;
	previousVersion?: string;
}) {
	if (!(previousVersion && changes)) {
		return (
			<p className="font-semibold text-muted-foreground text-sm">
				First version in mocodb, nothing to compare with.
			</p>
		);
	}
	if (countTotal(changes) === 0) {
		return (
			<p className="font-semibold text-muted-foreground text-sm">
				No released content changed since {previousVersion}.
			</p>
		);
	}
	return (
		<dl className="flex flex-wrap gap-2">
			{CHANGE_TYPES.map((type) => (
				<div
					className="flex items-baseline gap-2 rounded-xl bg-muted px-3 py-2"
					key={type}
				>
					<dt className="font-bold text-muted-foreground text-xs uppercase tracking-wide">
						{CHANGE_LABEL[type]}
					</dt>
					<dd className="font-black font-heading text-heading text-lg tabular-nums leading-none">
						{changes[type]}
					</dd>
				</div>
			))}
		</dl>
	);
}

/** Released records of a version per kind, each linking to its shelf. */
export function KindCountGrid({ info }: { info: VersionInfo }) {
	return (
		<ul className="grid gap-3 *:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
			{kindCounts(info).map(({ kind, count }) => (
				<li key={kind}>
					<Link
						className="flex items-center gap-3 rounded-2xl bg-card p-3.5 shadow-[0_4px_0_var(--surface-lip)] outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
						href={kindHref(kind)}
					>
						<KindTile kind={kind} size="sm" />
						<span className="min-w-0 flex-1 truncate font-black font-heading text-heading uppercase">
							{KIND_INFO[kind].plural}
						</span>
						<span className="font-black font-heading text-heading-accent tabular-nums">
							{count}
						</span>
					</Link>
				</li>
			))}
		</ul>
	);
}

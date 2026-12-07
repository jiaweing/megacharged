import { hasPatchHistory } from "@mocodb/game-data/site";
import { Tag } from "@mocodb/ui/components/tag";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Offline, PageBand } from "@/components/game/bits";
import { DiffCounts, PatchesCrumb } from "@/components/game/patch-bits";
import { importedOn, releaseDay, versionTotal } from "@/lib/game/patches";
import { getVersions } from "@/lib/game-api";

export const metadata: Metadata = {
	description:
		"Every mo.co game version in mocodb and what changed in its released content.",
	title: "Patches",
};

export default async function PatchesPage() {
	const versions = await getVersions();
	// One version has nothing to be compared with, so there is no page yet.
	if (versions && !hasPatchHistory(versions.versions)) {
		notFound();
	}

	return (
		<>
			<PageBand>
				<PatchesCrumb />
				<div className="flex max-w-3xl flex-col items-start gap-5">
					<Tag tone="orange">Patch notes</Tag>
					<h1 className="moco-display text-[clamp(2.4rem,8vw,4.75rem)] text-white">
						What <span className="text-moco-cyan">changed</span>
					</h1>
					<p className="max-w-xl font-medium text-lg/relaxed text-white/85">
						Each game version mocodb has read, compared with the one before it.
						Only content that is live in the game counts.
					</p>
				</div>
			</PageBand>

			{versions ? (
				<section className="mx-auto w-full max-w-6xl px-5 pt-2 pb-20 md:px-8 md:pb-28">
					<ol className="flex flex-col gap-4">
						{versions.versions.map((info) => (
							<li key={info.gameVersion}>
								<Link
									className="flex flex-col gap-4 rounded-2xl bg-card p-5 text-card-foreground shadow-[0_3px_0_var(--surface-lip)] outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60 md:flex-row md:items-center md:justify-between"
									href={`/patches/${encodeURIComponent(info.gameVersion)}`}
								>
									<div className="flex flex-col gap-1">
										<p className="flex items-center gap-3">
											<span className="font-black font-heading text-3xl text-heading uppercase leading-none tracking-tight">
												{info.gameVersion}
											</span>
											{info.gameVersion === versions.latest ? (
												<Tag tone="mint">Latest</Tag>
											) : null}
										</p>
										<p className="font-semibold text-muted-foreground text-sm">
											{info.releasedAt
												? `Released ${releaseDay(info.releasedAt)}. `
												: ""}
											Content {info.contentVersion}, read {importedOn(info)},{" "}
											{versionTotal(info)} released entries
										</p>
									</div>
									<DiffCounts
										changes={info.changes}
										previousVersion={info.previousVersion}
									/>
								</Link>
							</li>
						))}
					</ol>
				</section>
			) : (
				<Offline what="the patch list" />
			)}
		</>
	);
}

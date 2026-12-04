import { Tag } from "@mocodb/ui/components/tag";
import type { Metadata } from "next";
import Link from "next/link";

import { Offline, PageBand } from "@/components/game/bits";
import { DiffCounts, PatchesCrumb } from "@/components/game/patch-bits";
import { getDiff } from "@/lib/game/patch-api";
import { importedOn, versionTotal } from "@/lib/game/patches";
import { getVersions } from "@/lib/game-api";

export const metadata: Metadata = {
	description:
		"Every mo.co game version in mocodb and what changed in its released content.",
	title: "Patches",
};

export default async function PatchesPage() {
	const versions = await getVersions();
	const diffs = versions
		? await Promise.all(versions.versions.map((v) => getDiff(v.gameVersion)))
		: [];

	return (
		<>
			<PageBand>
				<PatchesCrumb />
				<div className="flex max-w-3xl flex-col items-start gap-5">
					<Tag tone="orange">Patch notes</Tag>
					<h1 className="moco-display text-[clamp(2.4rem,8vw,4.75rem)] text-white">
						What <span className="text-moco-mint">changed</span>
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
						{versions.versions.map((info, index) => (
							<li key={info.gameVersion}>
								<Link
									className="flex flex-col gap-4 rounded-2xl bg-card p-5 text-card-foreground shadow-[0_5px_0_var(--surface-lip)] outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60 md:flex-row md:items-center md:justify-between"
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
											Content {info.contentVersion}, read {importedOn(info)},{" "}
											{versionTotal(info)} released entries
										</p>
									</div>
									<DiffCounts diff={diffs[index]} />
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

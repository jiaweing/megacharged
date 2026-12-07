import { CHANGE_TYPES, type ChangeType } from "@mocodb/game-data/records";
import { hasPatchHistory } from "@mocodb/game-data/site";
import { Tag } from "@mocodb/ui/components/tag";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Offline, PageBand, SectionHead } from "@/components/game/bits";
import { ChangeList } from "@/components/game/change-list";
import {
	DiffCounts,
	KindCountGrid,
	PatchesCrumb,
} from "@/components/game/patch-bits";
import { getDiff } from "@/lib/game/patch-api";
import {
	CHANGE_LABEL,
	CHANGE_TONE,
	diffCounts,
	diffSize,
	groupByKind,
	importedOn,
	neighbours,
	releaseDay,
	versionTotal,
} from "@/lib/game/patches";
import { getVersions } from "@/lib/game-api";

type Params = Promise<{ version: string }>;

const CHANGE_NOTE: Record<ChangeType, string> = {
	added: "New in this version, or released in it for the first time.",
	changed: "Names, text, stats or map data differ from the version before.",
	removed:
		"Live in the version before, gone or no longer released now. Each page shows the record as it was.",
};

export async function generateMetadata({
	params,
}: {
	params: Params;
}): Promise<Metadata> {
	const { version } = await params;
	return {
		description: `What changed in mo.co ${version}: added, changed and removed released content.`,
		title: `Patch ${version}`,
	};
}

function VersionLink({ label, version }: { label: string; version?: string }) {
	if (!version) {
		return null;
	}
	return (
		<Link
			className="font-black font-heading text-moco-cyan text-sm uppercase tracking-wide hover:text-white"
			href={`/patches/${encodeURIComponent(version)}`}
		>
			{label} {version}
		</Link>
	);
}

export default async function PatchPage({ params }: { params: Params }) {
	const { version } = await params;
	const [diff, versions] = await Promise.all([getDiff(version), getVersions()]);
	// An unknown version, or the only version: nothing to be compared with.
	if (diff === null || (versions && !hasPatchHistory(versions.versions))) {
		notFound();
	}
	const info = versions?.versions.find((v) => v.gameVersion === version);
	if (!(diff && versions && info)) {
		return (
			<>
				<PageBand>
					<PatchesCrumb version={version} />
				</PageBand>
				<Offline what="this patch" />
			</>
		);
	}
	const { newer, older } = neighbours(versions.versions, version);

	return (
		<>
			<PageBand>
				<PatchesCrumb version={version} />
				<div className="flex max-w-3xl flex-col items-start gap-5">
					<Tag tone="orange">
						{diff.previousVersion
							? `Compared with ${diff.previousVersion}`
							: "First version"}
					</Tag>
					<h1 className="moco-display text-[clamp(2.4rem,8vw,4.75rem)] text-white">
						Patch {version}
					</h1>
					<p className="max-w-xl font-medium text-lg/relaxed text-white/85">
						{info.releasedAt ? `Released ${releaseDay(info.releasedAt)}. ` : ""}
						Content {info.contentVersion}, read {importedOn(info)}.{" "}
						{versionTotal(info)} released entries.
					</p>
					<div className="flex flex-wrap gap-5">
						<VersionLink label="Older:" version={older} />
						<VersionLink label="Newer:" version={newer} />
					</div>
				</div>
			</PageBand>

			<div className="mx-auto flex w-full max-w-6xl flex-col gap-16 px-5 pt-2 pb-20 md:gap-20 md:px-8 md:pb-28">
				{diff.previousVersion ? (
					<section className="flex flex-col gap-6">
						<SectionHead
							accent="glance"
							tag="Summary"
							title="At a"
							tone="navy"
						/>
						<DiffCounts
							changes={diffCounts(diff)}
							previousVersion={diff.previousVersion}
						/>
					</section>
				) : null}

				{diff.previousVersion && diffSize(diff) > 0
					? CHANGE_TYPES.filter((type) => diff[type].length > 0).map((type) => (
							<section className="flex flex-col gap-8" key={type}>
								<SectionHead
									accent={String(diff[type].length)}
									tag={CHANGE_LABEL[type]}
									title={CHANGE_LABEL[type]}
									tone={CHANGE_TONE[type]}
								>
									<p className="max-w-2xl font-medium text-base/relaxed text-muted-foreground">
										{CHANGE_NOTE[type]}
									</p>
								</SectionHead>
								<ChangeList
									groups={groupByKind(diff[type])}
									linked={diff.linked}
									type={type}
								/>
							</section>
						))
					: null}

				<section className="flex flex-col gap-8">
					<SectionHead
						accent={version}
						tag="In this version"
						title="Released in"
						tone="mint"
					>
						<p className="max-w-2xl font-medium text-base/relaxed text-muted-foreground">
							{diff.previousVersion
								? "Everything live in this version, by shelf."
								: "This is the first version mocodb read, so it is the baseline later patches are compared with."}
						</p>
					</SectionHead>
					<KindCountGrid info={info} />
				</section>
			</div>
		</>
	);
}

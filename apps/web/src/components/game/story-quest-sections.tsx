import type { EntityDetail } from "@mocodb/game-data/api";
import type { StoryQuestData } from "@mocodb/game-data/story-quest";
import { Tag } from "@mocodb/ui/components/tag";
import { CalendarCheckIcon, LockOpenIcon, MapPinIcon } from "lucide-react";
import Link from "next/link";

import { SectionHead } from "@/components/game/bits";
import {
	chatText,
	type PlaceRole,
	type StepPlace,
	stepJobs,
} from "@/lib/game/story-quest";
import { entityHref } from "@/lib/kind-style";
import { dataOf, refId } from "@/lib/map/entry-links";
import type { EntryLink as MarkerLink } from "@/lib/map/model";

const xpFormat = new Intl.NumberFormat("en");

const ROLE = {
	daily: { icon: CalendarCheckIcon, lead: "Daily missions open in" },
	go: { icon: MapPinIcon, lead: "Go to" },
	unlock: { icon: LockOpenIcon, lead: "Unlocks" },
} as const satisfies Record<PlaceRole, unknown>;

function PlaceLink({
	place,
	links,
}: {
	place: StepPlace;
	links: Record<string, MarkerLink>;
}) {
	const link = links[refId(place.ref)];
	if (!link) {
		return null;
	}
	const { icon: Icon, lead } = ROLE[place.role];
	return (
		<li>
			<Link
				className="inline-flex min-h-9 items-center gap-2 rounded-xl bg-muted px-3 py-1.5 font-semibold text-foreground text-sm outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60"
				href={entityHref(link.kind, link.slug)}
			>
				<Icon
					aria-hidden="true"
					className="size-4 shrink-0 text-heading-accent"
				/>
				<span>
					{lead} <span className="font-black">{link.name}</span>
				</span>
			</Link>
		</li>
	);
}

/** The chat thread of a story quest: who says what, and what each step asks for. */
export function StoryQuestSections({
	entity,
	links,
}: {
	entity: EntityDetail;
	links: Record<string, MarkerLink>;
}) {
	// The API may leave a list out (see creatureOf); read both with defaults.
	const {
		campaigns: campaignRefs = [],
		mainQuestReq,
		steps = [],
	} = dataOf<StoryQuestData>(entity);
	const before = mainQuestReq ? links[refId(mainQuestReq)] : undefined;
	const campaigns = campaignRefs
		.map((ref) => links[refId(ref)])
		.filter((link): link is MarkerLink => !!link);
	return (
		<section className="flex flex-col gap-8">
			<SectionHead
				accent="chat"
				tag="Story quest"
				title="Read the"
				tone="violet"
			>
				<p className="max-w-2xl font-medium text-base/relaxed text-muted-foreground">
					Every message of this quest in order, with the places and rewards the
					game data names.
					{campaigns.map((campaign) => (
						<span key={campaign.slug}>
							{" "}
							Part of{" "}
							<Link
								className="font-bold text-heading-accent underline underline-offset-4"
								href={entityHref(campaign.kind, campaign.slug)}
							>
								{campaign.name}
							</Link>
							.
						</span>
					))}
					{before ? (
						<span>
							{" "}
							Comes after{" "}
							<Link
								className="font-bold text-heading-accent underline underline-offset-4"
								href={entityHref(before.kind, before.slug)}
							>
								{before.name}
							</Link>
							.
						</span>
					) : null}
				</p>
			</SectionHead>
			<ol className="flex max-w-3xl flex-col gap-4 *:min-w-0">
				{steps.map((step, index) => {
					const jobs = stepJobs(step);
					const speaker = step.chatCharacter?.name;
					const places = jobs.places.filter((place) => links[refId(place.ref)]);
					return (
						<li className="flex items-start gap-3" key={step.key}>
							<span
								aria-hidden="true"
								className="mt-1 flex size-10 shrink-0 items-center justify-center rounded-full bg-primary font-black font-heading text-lg text-primary-foreground uppercase shadow-[0_3px_0_var(--primary-lip)]"
							>
								{speaker?.charAt(0) ?? index + 1}
							</span>
							<div className="flex min-w-0 flex-col gap-3 rounded-3xl rounded-tl-lg bg-card p-5 shadow-[0_6px_0_var(--surface-lip)]">
								<p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
									{speaker ? (
										<span className="font-black font-heading text-heading-accent text-sm uppercase tracking-wide">
											{speaker}
										</span>
									) : null}
									<span className="font-bold text-muted-foreground text-xs uppercase tracking-wide">
										Step {step.stepNumber ?? index + 1}
									</span>
								</p>
								{step.text ? (
									<p className="whitespace-pre-line break-words font-semibold text-base/relaxed text-card-foreground">
										{chatText(step.text)}
									</p>
								) : null}
								{jobs.texts.length > 0 ? (
									<ul className="flex flex-wrap gap-2">
										{jobs.texts.map((text) => (
											<li
												className="rounded-lg bg-muted px-2.5 py-1 font-semibold text-muted-foreground text-sm"
												key={text}
											>
												{text}
											</li>
										))}
									</ul>
								) : null}
								{places.length > 0 || jobs.xp > 0 ? (
									<ul className="flex flex-wrap items-center gap-2">
										{places.map((place) => (
											<PlaceLink
												key={`${place.role}:${refId(place.ref)}`}
												links={links}
												place={place}
											/>
										))}
										{jobs.xp > 0 ? (
											<li>
												<Tag tone="amber">
													Reward {xpFormat.format(jobs.xp)} XP
												</Tag>
											</li>
										) : null}
									</ul>
								) : null}
							</div>
						</li>
					);
				})}
			</ol>
		</section>
	);
}

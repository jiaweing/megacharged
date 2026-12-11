"use client";

import type { EntityDetail } from "@mocodb/game-data/api";
import type { QuestlineData } from "@mocodb/game-data/entity";
import type { StoryQuestData } from "@mocodb/game-data/story-quest";
import { MapPinIcon } from "lucide-react";

import { questWords, stepObjectives } from "@/lib/game/quest-words";
import { chatText, stepJobs } from "@/lib/game/story-quest";
import { dataOf, refId, toLinks } from "@/lib/map/entry-links";
import type { EntryLink } from "@/lib/map/model";

import { number } from "./panel-styles";
import { type RecordActions, RecordLink, Section } from "./record-bits";

/** The sections of a questline (its steps) and of a story quest (its chat). */

export function QuestSteps({
	actions,
	entity,
}: {
	actions: RecordActions;
	entity: EntityDetail;
}) {
	const data = dataOf<QuestlineData>(entity);
	const links = toLinks(entity);
	const area = data.area ? links[refId(data.area)] : undefined;
	const steps = data.steps ?? [];
	return (
		<>
			{area ? (
				<Section title="Starts in">
					<RecordLink link={area} onOpen={actions.onOpen} />
				</Section>
			) : null}
			{steps.length > 0 ? (
				<Section
					title={`Step by step, ${steps.length} ${steps.length === 1 ? "step" : "steps"}`}
				>
					<ol className="flex flex-col gap-1.5">
						{steps.map((step, index) => (
							<li
								className="flex gap-2.5 rounded-xl bg-muted p-3"
								// biome-ignore lint/suspicious/noArrayIndexKey: quest steps are an ordered list
								key={index}
							>
								<span className="font-black font-heading text-count text-lg tabular-nums leading-none">
									{index + 1}
								</span>
								<div className="flex min-w-0 flex-col gap-1.5">
									<p className="whitespace-pre-line font-medium text-foreground text-sm/snug">
										{step.text}
									</p>
									{stepObjectives(step.text ?? "", step.objectives).length ? (
										<ul className="flex flex-col gap-0.5">
											{stepObjectives(step.text ?? "", step.objectives).map(
												(objective) => (
													<li
														className="font-label font-medium text-muted-foreground text-xs/snug"
														key={objective}
													>
														{objective}
													</li>
												)
											)}
										</ul>
									) : null}
									{step.reward ? (
										<p className="font-bold font-label text-count text-xs">
											Reward {questWords(step.reward)}
										</p>
									) : null}
								</div>
							</li>
						))}
					</ol>
				</Section>
			) : null}
		</>
	);
}

export function StoryChat({
	actions,
	entity,
}: {
	actions: RecordActions;
	entity: EntityDetail;
}) {
	const {
		campaigns: campaignRefs = [],
		mainQuestReq,
		steps = [],
	} = dataOf<StoryQuestData>(entity);
	const links = toLinks(entity);
	const before = mainQuestReq ? links[refId(mainQuestReq)] : undefined;
	const campaigns = campaignRefs
		.map((ref) => links[refId(ref)])
		.filter((link): link is EntryLink => Boolean(link));
	const lead = {
		daily: "Daily missions open in",
		go: "Go to",
		unlock: "Unlocks",
	};
	return (
		<>
			{campaigns.length > 0 || before ? (
				<Section title="Where it sits">
					<div className="flex flex-col gap-1">
						{campaigns.map((campaign) => (
							<RecordLink
								key={campaign.slug}
								link={campaign}
								onOpen={actions.onOpen}
								tag="Part of"
							/>
						))}
						{before ? (
							<RecordLink
								link={before}
								onOpen={actions.onOpen}
								tag="Comes after"
							/>
						) : null}
					</div>
				</Section>
			) : null}
			{steps.length > 0 ? (
				<Section
					title={`The chat, ${steps.length} ${steps.length === 1 ? "message" : "messages"}`}
				>
					<ol className="flex flex-col gap-1.5">
						{steps.map((step, index) => {
							const jobs = stepJobs(step);
							const speaker = step.chatCharacter?.name;
							const places = jobs.places.filter(
								(place) => links[refId(place.ref)]
							);
							return (
								<li
									className="flex flex-col gap-1.5 rounded-xl bg-muted p-3"
									key={step.key}
								>
									<p className="flex items-baseline gap-2">
										{speaker ? (
											<span className="font-bold font-label text-heading-accent text-xs">
												{speaker}
											</span>
										) : null}
										<span className="font-label font-medium text-muted-foreground text-xs">
											Step {step.stepNumber ?? index + 1}
										</span>
									</p>
									{step.text ? (
										<p className="whitespace-pre-line break-words font-medium text-foreground text-sm/snug">
											{chatText(step.text)}
										</p>
									) : null}
									{jobs.texts.map((text) => (
										<p
											className="font-label font-medium text-muted-foreground text-xs/snug"
											key={text}
										>
											{text}
										</p>
									))}
									{places.map((place) => {
										const link = links[refId(place.ref)];
										return link ? (
											<button
												className="flex items-center gap-1.5 self-start rounded-md font-label font-semibold text-heading-accent text-xs outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
												key={`${place.role}:${refId(place.ref)}`}
												onClick={() => actions.onOpen(link)}
												type="button"
											>
												<MapPinIcon
													aria-hidden="true"
													className="size-3.5 stroke-[2.75]"
												/>
												{lead[place.role]} {link.name}
											</button>
										) : null;
									})}
									{jobs.xp > 0 ? (
										<p className="font-bold font-label text-count text-xs">
											Reward {number.format(jobs.xp)} XP
										</p>
									) : null}
								</li>
							);
						})}
					</ol>
				</Section>
			) : null}
		</>
	);
}

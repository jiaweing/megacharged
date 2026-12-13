"use client";

import { SOURCE_REPO, SOURCE_URL } from "@mocodb/game-data/site";
import { buttonVariants } from "@mocodb/ui/components/button";
import { cn } from "@mocodb/ui/lib/utils";
import { StarIcon } from "lucide-react";
import { useEffect, useState } from "react";

const STARS_KEY = "mc:source-stars";
const WHOLE_NUMBER = /^\d+$/;

/** The repo's star count from GitHub's public API, kept for the visit. */
async function readStars(): Promise<number | null> {
	const kept = sessionStorage.getItem(STARS_KEY);
	if (kept !== null && WHOLE_NUMBER.test(kept)) {
		return Number(kept);
	}
	const res = await fetch(`https://api.github.com/repos/${SOURCE_REPO}`, {
		headers: { Accept: "application/vnd.github+json" },
	});
	if (!res.ok) {
		return null;
	}
	const body = (await res.json()) as { stargazers_count?: unknown };
	const stars = body.stargazers_count;
	if (typeof stars !== "number" || !Number.isInteger(stars) || stars < 0) {
		return null;
	}
	sessionStorage.setItem(STARS_KEY, String(stars));
	return stars;
}

/** GitHub's mark (Octicons mark-github, MIT). */
function GitHubMark({ className }: { className?: string }) {
	return (
		<svg
			aria-hidden="true"
			className={className}
			fill="currentColor"
			viewBox="0 0 16 16"
		>
			<path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
		</svg>
	);
}

/**
 * The top bar's link to the site's open source code on GitHub, with the
 * repo's real star count once GitHub answers (nothing is shown in its place
 * before that or when GitHub cannot be reached). From tablet width up; on a
 * phone the notice under the map links the code instead.
 */
export function GitHubButton() {
	const [stars, setStars] = useState<number | null>(null);

	useEffect(() => {
		let live = true;
		readStars()
			.then((count) => {
				if (live) {
					setStars(count);
				}
			})
			.catch(() => undefined);
		return () => {
			live = false;
		};
	}, []);

	const label =
		stars === null
			? "Source code on GitHub"
			: `Source code on GitHub, ${stars.toLocaleString("en")} ${stars === 1 ? "star" : "stars"}`;

	return (
		<a
			aria-label={label}
			className={cn(
				buttonVariants({ size: "sm", variant: "ghost" }),
				"hidden px-2.5 text-white normal-case tracking-normal hover:text-white md:inline-flex hover:[--slab:rgb(255_255_255/15%)]"
			)}
			href={SOURCE_URL}
			rel="noreferrer"
			target="_blank"
			title={label}
		>
			<GitHubMark className="size-5" />
			{stars === null ? null : (
				<span className="flex items-center gap-1 font-label font-semibold text-sm tabular-nums">
					<StarIcon aria-hidden="true" className="size-3.5 stroke-[2.5]" />
					{stars.toLocaleString("en")}
				</span>
			)}
		</a>
	);
}

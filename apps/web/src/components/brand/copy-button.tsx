"use client";

import { buttonVariants } from "@mocodb/ui/components/button";
import { cn } from "@mocodb/ui/lib/utils";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useEffect, useState } from "react";

/** How long the button says what happened before it offers to copy again. */
const SHOWN_MS = 1600;

type Copied = "idle" | "done" | "failed";

const LABEL: Record<Copied, string> = {
	done: "Copied",
	failed: "Not copied",
	idle: "Copy",
};

/**
 * Copies a short value, such as a colour's hex, and says so on the button.
 * The value itself stays on the page as text, so it can still be selected
 * where the browser does not let a page write to the clipboard.
 */
export function CopyButton({
	className,
	what,
	value,
}: {
	className?: string;
	/** What is copied, for screen readers: "the hex of Orange". */
	what: string;
	value: string;
}) {
	const [copied, setCopied] = useState<Copied>("idle");

	useEffect(() => {
		if (copied === "idle") {
			return;
		}
		const timer = window.setTimeout(() => setCopied("idle"), SHOWN_MS);
		return () => window.clearTimeout(timer);
	}, [copied]);

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(value);
			setCopied("done");
		} catch {
			setCopied("failed");
		}
	};

	return (
		<button
			aria-label={`Copy ${what}, ${value}`}
			className={cn(
				buttonVariants({ size: "xs", variant: "secondary" }),
				className
			)}
			onClick={copy}
			type="button"
		>
			{copied === "done" ? (
				<CheckIcon aria-hidden="true" data-icon="inline-start" />
			) : (
				<CopyIcon aria-hidden="true" data-icon="inline-start" />
			)}
			<span aria-live="polite">{LABEL[copied]}</span>
		</button>
	);
}

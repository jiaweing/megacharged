import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "@mocodb/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

function BubbleGroup({ className, ...props }: React.ComponentProps<"div">) {
	return (
		<div
			className={cn("flex min-w-0 flex-col gap-2", className)}
			data-slot="bubble-group"
			{...props}
		/>
	);
}

const bubbleVariants = cva(
	"group/bubble relative mb-2.5 flex w-fit min-w-0 max-w-[80%] flex-col gap-1 [--bubble-bg:var(--muted)] after:absolute after:top-[calc(100%-1px)] after:left-4 after:h-3 after:w-5 after:bg-(--bubble-bg) data-[variant=ghost]:mb-0 data-[variant=ghost]:max-w-full data-[align=end]:self-end data-[align=end]:after:right-4 data-[align=end]:after:left-auto data-[variant=ghost]:after:hidden data-[variant=outline]:after:hidden group-data-[align=end]/message:self-end after:[clip-path:polygon(0_0,100%_0,22%_100%)] data-[align=end]:after:[clip-path:polygon(0_0,100%_0,78%_100%)]",
	{
		defaultVariants: {
			variant: "default",
		},
		variants: {
			variant: {
				default:
					"[--bubble-bg:var(--primary)] *:data-[slot=bubble-content]:bg-primary *:data-[slot=bubble-content]:text-primary-foreground [&>[data-slot=bubble-content]:is(button,a):hover]:bg-primary/80",
				destructive:
					"[--bubble-bg:var(--destructive)] *:data-[slot=bubble-content]:bg-destructive *:data-[slot=bubble-content]:text-white [&>[data-slot=bubble-content]:is(button,a):hover]:brightness-110",
				ghost:
					"border-none *:data-[slot=bubble-content]:rounded-none *:data-[slot=bubble-content]:bg-transparent *:data-[slot=bubble-content]:p-0 [&>[data-slot=bubble-content]:is(button,a):hover]:bg-muted [&>[data-slot=bubble-content]:is(button,a):hover]:text-foreground dark:[&>[data-slot=bubble-content]:is(button,a):hover]:bg-muted/50",
				muted:
					"*:data-[slot=bubble-content]:bg-muted [&>[data-slot=bubble-content]:is(button,a):hover]:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_5%)]",
				outline:
					"*:data-[slot=bubble-content]:border-border *:data-[slot=bubble-content]:bg-background [&>[data-slot=bubble-content]:is(button,a):hover]:bg-muted [&>[data-slot=bubble-content]:is(button,a):hover]:text-foreground dark:[&>[data-slot=bubble-content]:is(button,a):hover]:bg-input/30",
				secondary:
					"[--bubble-bg:var(--card)] *:data-[slot=bubble-content]:bg-card *:data-[slot=bubble-content]:text-card-foreground [&>[data-slot=bubble-content]:is(button,a):hover]:bg-accent",
				tinted:
					"[--bubble-bg:oklch(from_var(--primary)_0.93_calc(c*0.4)_h)] *:data-[slot=bubble-content]:bg-[oklch(from_var(--primary)_0.93_calc(c*0.4)_h)] *:data-[slot=bubble-content]:text-foreground dark:*:data-[slot=bubble-content]:bg-[oklch(from_var(--primary)_0.3_calc(c*0.4)_h)] dark:[--bubble-bg:oklch(from_var(--primary)_0.3_calc(c*0.4)_h)] [&>[data-slot=bubble-content]:is(button,a):hover]:bg-[oklch(from_var(--primary)_0.88_calc(c*0.5)_h)] dark:[&>[data-slot=bubble-content]:is(button,a):hover]:bg-[oklch(from_var(--primary)_0.35_calc(c*0.5)_h)]",
			},
		},
	}
);

function Bubble({
	variant = "default",
	align = "start",
	className,
	...props
}: React.ComponentProps<"div"> &
	VariantProps<typeof bubbleVariants> & {
		align?: "start" | "end";
	}) {
	return (
		<div
			className={cn(bubbleVariants({ variant }), className)}
			data-align={align}
			data-slot="bubble"
			data-variant={variant}
			{...props}
		/>
	);
}

function BubbleContent({
	className,
	render,
	...props
}: useRender.ComponentProps<"div">) {
	return useRender({
		defaultTagName: "div",
		props: mergeProps<"div">(
			{
				className: cn(
					"wrap-break-word w-fit min-w-0 max-w-full overflow-hidden rounded-2xl border-0 px-4 py-2.5 font-medium text-sm leading-relaxed group-data-[align=end]/bubble:self-end [button,a]:outline-none [button,a]:transition-colors [button,a]:focus-visible:ring-3 [button,a]:focus-visible:ring-ring/60 [button]:text-left",
					className
				),
			},
			props
		),
		render,
		state: {
			slot: "bubble-content",
		},
	});
}

const bubbleReactionsVariants = cva(
	"absolute z-10 flex w-fit shrink-0 items-center justify-center gap-1 rounded-lg bg-muted px-1.5 py-0.5 font-bold text-xs ring-2 ring-background has-[button]:p-0",
	{
		defaultVariants: {
			align: "end",
			side: "bottom",
		},
		variants: {
			align: {
				end: "right-3",
				start: "left-3",
			},
			side: {
				bottom: "bottom-0 translate-y-3/4",
				top: "top-0 -translate-y-3/4",
			},
		},
	}
);

function BubbleReactions({
	side = "bottom",
	align = "end",
	className,
	...props
}: React.ComponentProps<"div"> & {
	align?: "start" | "end";
	side?: "top" | "bottom";
}) {
	return (
		<div
			className={cn(bubbleReactionsVariants({ align, side }), className)}
			data-align={align}
			data-side={side}
			data-slot="bubble-reactions"
			{...props}
		/>
	);
}

export { Bubble, BubbleContent, BubbleGroup, BubbleReactions };

import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "@mocodb/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

const markerVariants = cva(
	"group/marker relative flex min-h-4 w-full items-center gap-2 text-left font-black font-heading text-muted-foreground text-xs uppercase tracking-wide [&_svg:not([class*='size-'])]:size-3.5 [a]:underline [a]:underline-offset-3 [a]:hover:text-foreground",
	{
		variants: {
			variant: {
				border: "pb-2",
				default: "",
				separator:
					"before:mr-1 before:h-0.5 before:min-w-0 before:flex-1 before:rounded-full before:bg-muted after:ml-1 after:h-0.5 after:min-w-0 after:flex-1 after:rounded-full after:bg-muted",
			},
		},
	}
);

function Marker({
	className,
	variant = "default",
	render,
	...props
}: useRender.ComponentProps<"div"> & VariantProps<typeof markerVariants>) {
	return useRender({
		defaultTagName: "div",
		props: mergeProps<"div">(
			{
				className: cn(markerVariants({ className, variant })),
			},
			props
		),
		render,
		state: {
			slot: "marker",
			variant,
		},
	});
}

function MarkerIcon({ className, ...props }: React.ComponentProps<"span">) {
	return (
		<span
			aria-hidden="true"
			className={cn(
				"size-3.5 shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
				className
			)}
			data-slot="marker-icon"
			{...props}
		/>
	);
}

function MarkerContent({ className, ...props }: React.ComponentProps<"span">) {
	return (
		<span
			className={cn(
				"wrap-break-word min-w-0 group-data-[variant=separator]/marker:flex-none group-data-[variant=separator]/marker:text-center *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
				className
			)}
			data-slot="marker-content"
			{...props}
		/>
	);
}

export { Marker, MarkerContent, MarkerIcon, markerVariants };

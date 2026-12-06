import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cn } from "@mocodb/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";

// The game's button: a slanted block with a heavy slanted label, a thin darker
// lip that the button sinks into when pressed and a lighter facet in the top
// right corner (button_confirm and button_orange_small in ui.sc). The plate is
// the .moco-slab pseudo element, so the label is not sheared. Icon buttons are
// the game's small squares, not slanted. Fills only, no outlines.
const buttonVariants = cva(
	"group/button moco-slab relative inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap border-0 font-black font-heading text-sm uppercase tracking-wide outline-none transition-[translate,filter] duration-100 [--slab-lip:transparent] hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/60 active:not-aria-[haspopup]:translate-y-[2px] disabled:pointer-events-none disabled:opacity-50 aria-invalid:ring-3 aria-invalid:ring-destructive/30 motion-reduce:transition-none active:not-aria-[haspopup]:[--slab-depth:1px] [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg]:stroke-[2.75]",
	{
		defaultVariants: {
			size: "default",
			variant: "default",
		},
		variants: {
			size: {
				default:
					"h-10 gap-2 px-5 has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4",
				icon: "size-10 [--slab-radius:0.5rem] [--slab-skew:0deg]",
				"icon-lg":
					"size-12 [--slab-depth:4px] [--slab-radius:0.625rem] [--slab-skew:0deg] [&_svg:not([class*='size-'])]:size-5",
				"icon-sm": "size-8 [--slab-radius:0.375rem] [--slab-skew:0deg]",
				"icon-xs":
					"size-7 [--slab-radius:0.375rem] [--slab-skew:0deg] [&_svg:not([class*='size-'])]:size-3",
				lg: "h-12 gap-2 px-7 text-base [--slab-depth:4px] [--slab-radius:0.3125rem] has-data-[icon=inline-end]:pr-5 has-data-[icon=inline-start]:pl-5 [&_svg:not([class*='size-'])]:size-5",
				sm: "h-8 gap-1.5 px-3.5 text-xs has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5 [&_svg:not([class*='size-'])]:size-3.5",
				xs: "h-7 gap-1 px-3 text-xs [--slab-depth:2px] has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3",
			},
			variant: {
				cta: "text-cta-foreground [--slab-lip:var(--cta-lip)] [--slab-shine:var(--cta-top)] [--slab:var(--cta)]",
				default:
					"text-primary-foreground [--slab-lip:var(--primary-lip)] [--slab:var(--primary)]",
				destructive:
					"text-white [--slab-lip:color-mix(in_oklch,var(--destructive),black_35%)] [--slab:var(--destructive)] focus-visible:ring-destructive/40",
				ghost:
					"[--slab:transparent] hover:text-accent-foreground hover:brightness-100 active:not-aria-[haspopup]:translate-y-px aria-expanded:text-accent-foreground hover:[--slab:var(--accent)] aria-expanded:[--slab:var(--accent)]",
				link: "h-auto p-0 font-sans font-semibold text-primary text-sm normal-case not-italic tracking-normal underline-offset-4 before:hidden hover:underline hover:brightness-100 active:not-aria-[haspopup]:translate-y-0 dark:text-moco-cyan",
				outline:
					"text-foreground [--slab-lip:var(--surface-lip)] [--slab:var(--card)] hover:text-accent-foreground hover:brightness-100 aria-expanded:text-accent-foreground hover:[--slab:var(--accent)] aria-expanded:[--slab:var(--accent)]",
				secondary:
					"text-secondary-foreground [--slab-lip:var(--secondary-lip)] [--slab:var(--secondary)]",
			},
		},
	}
);
function Button({
	className,
	variant = "default",
	size = "default",
	...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
	return (
		<ButtonPrimitive
			className={cn(buttonVariants({ className, size, variant }))}
			data-slot="button"
			{...props}
		/>
	);
}

export { Button, buttonVariants };

import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cn } from "@mocodb/ui/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";

// Chunky game button: heavy uppercase label and a darker lip that the button
// sinks into when pressed. Fills only, no outlines.
const buttonVariants = cva(
	"group/button relative inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-xl border-0 font-black font-heading text-sm uppercase tracking-wide shadow-[0_4px_0_var(--lip)] outline-none transition-[translate,box-shadow,background-color,filter] duration-100 [--lip:transparent] hover:brightness-110 focus-visible:ring-3 focus-visible:ring-ring/60 active:not-aria-[haspopup]:translate-y-[3px] active:not-aria-[haspopup]:shadow-[0_1px_0_var(--lip)] disabled:pointer-events-none disabled:opacity-50 aria-invalid:ring-3 aria-invalid:ring-destructive/30 motion-reduce:transition-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg]:stroke-[2.75]",
	{
		defaultVariants: {
			size: "default",
			variant: "default",
		},
		variants: {
			size: {
				default:
					"h-10 gap-2 px-4 has-data-[icon=inline-end]:pr-3 has-data-[icon=inline-start]:pl-3",
				icon: "size-10",
				"icon-lg":
					"size-12 rounded-2xl shadow-[0_5px_0_var(--lip)] [&_svg:not([class*='size-'])]:size-5",
				"icon-sm": "size-8 rounded-lg shadow-[0_3px_0_var(--lip)]",
				"icon-xs":
					"size-7 rounded-lg shadow-[0_3px_0_var(--lip)] [&_svg:not([class*='size-'])]:size-3",
				lg: "h-12 gap-2 rounded-2xl px-6 text-base shadow-[0_5px_0_var(--lip)] has-data-[icon=inline-end]:pr-4 has-data-[icon=inline-start]:pl-4 [&_svg:not([class*='size-'])]:size-5",
				sm: "h-8 gap-1.5 rounded-lg px-3 text-xs shadow-[0_3px_0_var(--lip)] has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3.5",
				xs: "h-7 gap-1 rounded-lg px-2.5 text-xs shadow-[0_3px_0_var(--lip)] has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3",
			},
			variant: {
				cta: "bg-linear-to-b from-(--cta-top) to-cta text-cta-foreground [--lip:var(--cta-lip)]",
				default:
					"bg-primary text-primary-foreground [--lip:var(--primary-lip)]",
				destructive:
					"bg-destructive text-white [--lip:color-mix(in_oklch,var(--destructive),black_35%)] focus-visible:ring-destructive/40",
				ghost:
					"shadow-none hover:bg-accent hover:text-accent-foreground hover:brightness-100 active:not-aria-[haspopup]:translate-y-px active:not-aria-[haspopup]:shadow-none aria-expanded:bg-accent aria-expanded:text-accent-foreground",
				link: "h-auto rounded-none p-0 font-sans font-semibold text-primary text-sm normal-case tracking-normal underline-offset-4 shadow-none hover:underline hover:brightness-100 active:not-aria-[haspopup]:translate-y-0 active:not-aria-[haspopup]:shadow-none dark:text-moco-cyan",
				outline:
					"bg-card text-foreground [--lip:var(--surface-lip)] hover:bg-accent hover:text-accent-foreground hover:brightness-100 aria-expanded:bg-accent aria-expanded:text-accent-foreground",
				secondary:
					"bg-secondary text-secondary-foreground [--lip:var(--secondary-lip)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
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

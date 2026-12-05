import { Shards } from "@mocodb/ui/components/shards";
import { Tag } from "@mocodb/ui/components/tag";
import Link from "next/link";

export default function HomePage() {
  return (
    <section className="moco-band flex flex-1 items-center overflow-hidden">
      <Shards />
      <div className="mx-auto flex w-full max-w-4xl flex-col items-start gap-6 px-6 py-24">
        <Tag tone="orange">mocodb docs</Tag>
        <h1 className="moco-display text-[clamp(2.6rem,9vw,5.5rem)] text-white">
          How mocodb <span className="text-moco-cyan">works</span>
        </h1>
        <p className="max-w-xl text-lg/relaxed font-medium text-white/85">
          Notes on the mocodb data and its API. The guides are still being
          written.
        </p>
        <Link
          href="/docs"
          className="inline-flex h-12 items-center rounded-2xl bg-linear-to-b from-(--cta-top) to-cta px-6 font-heading text-base font-black tracking-wide text-white uppercase shadow-[0_5px_0_var(--cta-lip)] hover:brightness-110 active:translate-y-[3px] active:shadow-[0_2px_0_var(--cta-lip)]"
        >
          Read the docs
        </Link>
      </div>
    </section>
  );
}

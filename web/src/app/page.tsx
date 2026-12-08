import { Contracts } from "@/components/contracts";
import { EventForm } from "@/components/event-form";
import { Latest, Mine } from "@/components/event-list";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";
import { Section } from "@/components/ui";

const STEPS = [
  ["Put tickets on sale", "In HYPE or any coin on Elysium, or free. Set how many there are, a per-wallet limit, and whether people can return them."],
  ["The money waits", "Ticket money stays in the contract until the event is over. If you cancel, every holder gets the full price back."],
  ["Scan at the door", "Holders show a pass their wallet signs. You or your door team scan it, and each ticket gets in once. Then anyone can pay you."],
] as const;

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Event tickets on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Tickets where the money waits <span className="text-gold">until the event happens.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            For a meetup, a party, a class or a conference. Cancelled? Everyone gets their money back. Can&apos;t go? Give your ticket away or resell it, never above face value.
          </p>
        </div>
        <Section id="sell" index="01" title="Sell tickets">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
            <EventForm />
            <ol className="space-y-4 self-start border border-line bg-panel-2 p-4">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="flex gap-3">
                  <span className="num text-[12px] text-sea">{String(i + 1).padStart(2, "0")}</span>
                  <span>
                    <span className="block text-[14px] font-semibold text-text">{t}</span>
                    <span className="mt-1 block text-[13px] leading-relaxed text-soft">{d}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </Section>
        <Latest index="02" />
        <Mine index="03" />
        <Lookup index="04" />
        <Contracts index="05" />
      </main>
      <Footer />
    </div>
  );
}

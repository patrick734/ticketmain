"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts({ index }: { index: string }) {
  const a = SITE.addresses;
  const E = SITE.event;
  const rows: [string, string][] = [
    ["Tickets", a.tickets],
    ["Fee vault", a.feeVault],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "Ticket money sits in the Tickets contract, not with the organiser, until the event is over. Nobody else can move it, including the Tickets team.",
    "If the organiser cancels, every holder can take back the full price. If they allowed returns, holders can also hand a ticket back before sales close, less the return fee they set.",
    `Tickets can be given away or resold here, never above face value. Resales pay the seller straight away, with no fee.`,
    `Doors open ${E.doorsOpenHours} hours before the start. The organiser, or a door wallet they named, checks each ticket in once against a pass the holder's wallet signs.`,
    `Holders who weren't let in can report the event until ${E.reportDays} days after it ends. If reports reach half the tickets sold, those holders can take back their price and the organiser is paid only for checked-in tickets.`,
    `Otherwise anyone can pay the organiser ${E.reportDays} days after the event ends.`,
    "The fee is set when an event is made (0.5% now, never above 2%) and is taken only from HYPE paid to the organiser. Buying, giving, resale, returns and refunds carry no fee.",
    "The team can change only the fee for events made later. Nobody can change an event once it's up.",
  ];
  return (
    <Section id="contracts" index={index} title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="space-y-3 self-start">
          <div className="divide-y divide-line border border-line">
            {rows.map(([label, addr]) => (
              <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
                <span className="text-[13px] text-soft">{label}</span>
                {addr ? (
                  <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                    {addr} ↗
                  </a>
                ) : (
                  <span className="num text-[11.5px] text-dim">at launch</span>
                )}
              </div>
            ))}
          </div>
          <p className="text-[12px] leading-relaxed text-muted">
            The contract makes sure money is only paid out by the rules above. It can&apos;t make sure the event is good, and it can&apos;t stop people trading
            tickets privately for more than face value. Buy from organisers you can check.
          </p>
        </div>
      </div>
    </Section>
  );
}

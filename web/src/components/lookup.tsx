"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useWalletInput } from "@/lib/tickets";
import { Section } from "./ui";

/** Open an event by its number or link, a ticket by its link, or a wallet's tickets by its address or .ely name. */
export function Lookup({ index }: { index: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const t = q.replace(/^#/, "");
  const isId = /^\d{1,12}$/.test(t);
  const link = t.match(/\/(e|t)\/(\d{1,18})(\/door)?\/?$/);
  const w = useWalletInput(isId || link ? "" : t);
  const go = () => {
    if (link) return router.push(`/${link[1]}/${link[2]}${link[3] ?? ""}`);
    if (isId) return router.push(`/e/${t}`);
    if (w.address) router.push(`/wallet/${w.address}`);
  };
  const ok = isId || !!link || !!w.address;
  return (
    <Section id="find" index={index} title="Find an event">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value.trim())}
          onKeyDown={(e) => e.key === "Enter" && ok && go()}
          placeholder="Event number, event or ticket link, 0x… wallet or name.ely"
          aria-label="find"
          spellCheck={false}
          className="num h-12 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
        />
        <button onClick={go} disabled={!ok} className="btn btn-gold h-12 sm:w-48">
          {w.looking ? "Looking up…" : "Open"}
        </button>
      </div>
      <p className="mt-1.5 text-[12.5px] text-muted">A wallet&apos;s page lists the tickets it holds and the events it organises. Everything here is public on-chain.</p>
    </Section>
  );
}

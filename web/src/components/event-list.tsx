"use client";

import Link from "next/link";
import type { Address } from "viem";
import { useAccount } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { lastIds, useNames } from "@/lib/coins";
import { short } from "@/lib/format";
import { useMounted, useNow } from "@/lib/hooks";
import { priceText, same, status, ticketStatus, toneClass, useEventCount, useEvents, useTickets, useTokenMeta, useWalletIds, whenText, type Ev } from "@/lib/tickets";
import { Section } from "./ui";

/** Events as rows: name, when, where, price, status. */
export function EventRows({ list, empty }: { list: Ev[]; empty: string }) {
  const names = useNames(list.map((e) => e.organiser));
  const meta = useTokenMeta(list.map((e) => e.token));
  const now = useNow();
  const mounted = useMounted();
  if (!list.length) return <p className="text-[13px] text-muted">{empty}</p>;
  return (
    <div className="divide-y divide-line border border-line">
      {list.map((e) => {
        const st = status(e, mounted ? now : 0);
        return (
          <Link key={e.id.toString()} href={`/e/${e.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-3 hover:bg-panel-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[14px] text-text">
                <span className="num text-[12px] text-dim">#{e.id.toString()} </span>
                {e.title}
              </span>
              <span className="num block truncate text-[11.5px] text-muted">
                {mounted ? whenText(e.startsAt) : ""}
                {e.place ? ` · ${e.place}` : ""} · by {names(e.organiser) ?? short(e.organiser)}
              </span>
            </span>
            <span className="flex items-center gap-2">
              <span className="num text-[13px] text-text">{priceText(e.price, meta(e.token))}</span>
              <span className={`chip ${toneClass[st.tone]}`}>{st.text}</span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/** The newest events on the contract. */
export function Latest({ index }: { index: string }) {
  const { count, loading } = useEventCount();
  const ids = lastIds(count, SITE.event.latest);
  const { list, loading: listLoading } = useEvents(ids);
  return (
    <Section id="events" index={index} title="Latest events" right={count ? <span className="num text-[11.5px] text-muted">{count.toString()} in all</span> : undefined}>
      {!IS_LIVE ? (
        <p className="text-[13px] text-muted">Events appear here once the contract is live.</p>
      ) : loading || listLoading ? (
        <p className="text-[13px] text-muted">Loading…</p>
      ) : (
        <EventRows list={list} empty="No events yet. Put the first one on sale above." />
      )}
      <p className="mt-2 text-[12px] text-muted">Anyone can sell tickets here. The contract holds the money, but it can&apos;t check the event itself: know who you&apos;re buying from.</p>
    </Section>
  );
}

/** The connected wallet's events and tickets. */
export function Mine({ index }: { index: string }) {
  const { address } = useAccount();
  const off = !IS_LIVE ? "This fills in once the contract is live." : !address ? "Connect your wallet to see your tickets and events." : null;
  return (
    <Section id="mine" index={index} title="Your tickets & events">
      {off ? <p className="text-[13px] text-muted">{off}</p> : <WalletEvents wallet={address!} you />}
    </Section>
  );
}

/** Any wallet's tickets (held now) and the events it organises. */
export function WalletEvents({ wallet, you = false }: { wallet: Address; you?: boolean }) {
  const ids = useWalletIds(wallet);
  const { list: held, loading: tl } = useTickets(ids.held);
  const now = held.filter((k) => same(k.owner, wallet));
  const eventIds = [...new Set([...ids.organised, ...now.map((k) => k.eventId)].map(String))].map(BigInt);
  const { list: events, loading } = useEvents(eventIds);
  const byId = new Map(events.map((e) => [e.id.toString(), e]));
  const mounted = useMounted();
  if (!IS_LIVE) return <p className="text-[13px] text-muted">Events appear here once the contract is live.</p>;
  if (ids.loading || loading || tl) return <p className="text-[13px] text-muted">Loading…</p>;
  const organised = ids.organised.map((i) => byId.get(i.toString())).filter((e): e is Ev => !!e);
  return (
    <div className="space-y-5">
      <div>
        <span className="label mb-2 block">
          {you ? "Your tickets" : "Tickets held"}
          {now.length ? ` · ${now.length}` : ""}
        </span>
        {!now.length ? (
          <p className="text-[13px] text-muted">{you ? "Tickets you get show up here." : "None."}</p>
        ) : (
          <div className="divide-y divide-line border border-line">
            {now.map((k) => {
              const e = byId.get(k.eventId.toString());
              if (!e) return null;
              const s = ticketStatus(e, k);
              return (
                <Link key={k.id.toString()} href={`/t/${k.id}`} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-3 hover:bg-panel-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] text-text">
                      <span className="num text-[12px] text-dim">Ticket #{k.id.toString()} · </span>
                      {e.title}
                    </span>
                    <span className="num block text-[11.5px] text-muted">{mounted ? whenText(e.startsAt) : ""}</span>
                  </span>
                  <span className={`chip ${toneClass[s.tone]}`}>{s.text}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
      <div>
        <span className="label mb-2 block">
          {you ? "Events you organise" : "Organises"}
          {organised.length ? ` · ${organised.length}` : ""}
        </span>
        <EventRows list={organised} empty={you ? "You haven't put an event on sale yet." : "None."} />
      </div>
    </div>
  );
}

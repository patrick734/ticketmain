"use client";

import Link from "next/link";
import { useState } from "react";
import type { Address } from "viem";
import { useAccount, useBalance, useReadContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { tickets, useNames, ZERO } from "@/lib/coins";
import { short } from "@/lib/format";
import { explain, useMounted, useNow, useReadyWallet } from "@/lib/hooks";
import {
  HYPE,
  STATE,
  amountText,
  canClose,
  canReport,
  failing,
  hoursText,
  onSale,
  priceText,
  refundable,
  reportEnds,
  same,
  soldOut,
  status,
  ticketStatus,
  toneClass,
  useBought,
  useEvent,
  useEventTickets,
  useIsDoor,
  useOwed,
  useTokenMeta,
  useWalletInput,
  whenText,
  type Ev,
  type Ticket,
  type TokenMeta,
} from "@/lib/tickets";
import { Note, until, useSend } from "./send";

type Send = ReturnType<typeof useSend>;

export function Box({ title, tone, children }: { title: string; tone?: "gold" | "amber"; children: React.ReactNode }) {
  const border = tone === "gold" ? "border-gold/40" : tone === "amber" ? "border-amber/50" : "";
  const text = tone === "gold" ? "!text-gold" : tone === "amber" ? "!text-amber" : "";
  return (
    <div className={`panel space-y-2.5 p-4 sm:p-5 ${border}`}>
      <span className={`label block ${text}`}>{title}</span>
      {children}
    </div>
  );
}

export function Fact({ label, value, title, accent }: { label: string; value: string; title?: string; accent?: boolean }) {
  return (
    <div className="min-w-0 border border-line bg-panel-2 px-3 py-2.5" title={title}>
      <span className="label block truncate">{label}</span>
      <span className={`num mt-1 block truncate text-[13.5px] ${accent ? "text-amber" : "text-soft"}`}>{value}</span>
    </div>
  );
}

/** One event: what, when and where, buying, your tickets, resales, the organiser's tools and paying out. */
export function EventView({ id }: { id: bigint }) {
  const { address } = useAccount();
  const now = useNow();
  const mounted = useMounted();
  const { e, loading } = useEvent(id);
  const all = useEventTickets(id, !!e);
  const names = useNames(e ? [e.organiser] : []);
  const meta = useTokenMeta(e ? [e.token] : []);
  const isDoor = useIsDoor(id, address);
  // Kept above the boxes so their messages stay on screen after the box they came from goes away.
  const buy = useSend();
  const approve = useSend();
  const mine = useSend();
  const resale = useSend();
  const org = useSend();
  const close = useSend();
  if (!IS_LIVE) return <p className="panel p-5 text-[14px] text-soft">Events appear here once the contract is live.</p>;
  if (loading) return <p className="panel p-5 text-[14px] text-muted">Loading event #{id.toString()}…</p>;
  if (!e) return <p className="panel p-5 text-[14px] text-soft">There&apos;s no event #{id.toString()}.</p>;

  const m = meta(e.token);
  const t = mounted ? now : 0;
  const st = status(e, t);
  const isOrg = same(address, e.organiser);
  const held = all.filter((k) => same(k.owner, address));
  const listed = all.filter((k) => k.listed && !same(k.owner, address));
  const when = mounted ? whenText(e.startsAt) : "…";

  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="label">Event #{e.id.toString()}</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">{e.title}</h1>
            <p className="num mt-1 text-[12px] text-muted">
              by{" "}
              <Link href={`/wallet/${e.organiser}`} className="text-soft hover:text-sea">
                {(names(e.organiser) ?? short(e.organiser)) + (isOrg ? " (you)" : "")}
              </Link>
            </p>
          </div>
          <span className={`chip ${toneClass[st.tone]}`}>
            <span className="dot !h-1.5 !w-1.5" />
            {st.text}
          </span>
        </div>
        <div className="mt-4 border border-gold/40 bg-panel-2 px-3.5 py-3">
          <p className="num text-[18px] font-semibold text-gold sm:text-[22px]">{when}</p>
          <p className="mt-1 break-words text-[14px] text-soft">{e.place || "Place not given"}</p>
          {mounted && e.state === STATE.Open && t < e.startsAt && <p className="num mt-1 text-[12px] text-muted">starts {until(e.startsAt, now)}</p>}
        </div>
        {e.about && <p className="mt-3 max-w-[820px] whitespace-pre-line break-words text-[14px] leading-relaxed text-soft">{e.about}</p>}
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-4 sm:grid-cols-4">
          <Fact label="Price" value={priceText(e.price, m)} />
          <Fact label="Tickets" value={`${e.sold} of ${e.capacity} sold`} />
          <Fact label="Lasts" value={hoursText(Math.round((e.endsAt - e.startsAt) / 3600))} />
          <Fact label="Returns" value={e.returnUntil ? (e.returnFeeBps ? `${100 - e.returnFeeBps / 100}% back` : "Full price back") : "None"} title={e.returnUntil && mounted ? `until ${whenText(e.returnUntil)}` : undefined} />
        </div>
        {e.token !== HYPE && (
          <p className="num mt-2 break-all text-[11.5px] text-muted">
            paid in{" "}
            <a href={`${ELYSIUM.explorer}/address/${e.token}`} target="_blank" rel="noreferrer" className="hover:text-sea">
              {e.token}
            </a>
          </p>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="order-2 space-y-4 lg:order-1">
          <Held e={e} m={m} list={held} t={t} mine={mine} />
          <Resale e={e} m={m} list={listed} t={t} resale={resale} />
          <Guarantees e={e} m={m} mounted={mounted} />
        </div>
        <div className="order-1 space-y-4 empty:hidden lg:order-2">
          {onSale(e, t) && !isOrg && <BuyBox e={e} m={m} held={held.length} buy={buy} approve={approve} />}
          <Note msg={approve.msg} />
          <Note msg={buy.msg} />
          <Note msg={mine.msg} />
          <Note msg={resale.msg} />
          {(isOrg || isDoor) && e.state === STATE.Open && (
            <Box title={isOrg ? "Your event" : "You're on the door"}>
              <p className="text-[13px] text-soft">
                {e.checkedIn} of {e.sold} tickets checked in. Doors open {SITE.event.doorsOpenHours} hours before the start.
              </p>
              <Link href={`/e/${e.id}/door`} className="btn btn-gold h-10 w-full">
                Open the door page
              </Link>
            </Box>
          )}
          {isOrg && e.state === STATE.Open && <OrganiserBox e={e} org={org} />}
          <Note msg={org.msg} />
          {canClose(e, t) && <CloseBox e={e} m={m} close={close} />}
          <Note msg={close.msg} />
          <OwedBox token={e.token} m={m} />
        </div>
      </div>
    </div>
  );
}

/** Buying from the organiser, with an approval first for coins. */
function BuyBox({ e, m, held, buy, approve }: { e: Ev; m: TokenMeta; held: number; buy: Send; approve: Send }) {
  const { address } = useAccount();
  const { ensure } = useReadyWallet();
  const [connectErr, setConnectErr] = useState<string | null>(null);
  const bought = useBought(e.id, address);
  const left = e.capacity - e.sold;
  const limit = Math.min(SITE.event.maxPerBuy, left, e.perWallet ? Math.max(0, e.perWallet - bought) : SITE.event.maxPerBuy);
  const [count, setCount] = useState(1);
  const n = Math.max(1, Math.min(count, Math.max(1, limit)));
  const total = e.price * BigInt(n);
  const isHype = e.token === HYPE;
  const hype = useBalance({ address, chainId: ELYSIUM.id, query: { enabled: !!address && isHype } }).data?.value;
  const coinQ = useReadContract({ address: e.token, abi: erc20Abi, functionName: "balanceOf", args: [address ?? ZERO], chainId: ELYSIUM.id, query: { enabled: !!address && !isHype } });
  const allowQ = useReadContract({
    address: e.token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [address ?? ZERO, SITE.addresses.tickets as Address],
    chainId: ELYSIUM.id,
    query: { enabled: !!address && !isHype },
  });
  const balance = isHype ? hype : (coinQ.data as bigint | undefined);
  const allowance = (allowQ.data as bigint | undefined) ?? 0n;
  const problem = soldOut(e)
    ? "Sold out. Look for a resale below."
    : limit < 1
      ? `You've bought the most this event allows per wallet (${e.perWallet}).`
      : address && balance != null && balance < total
        ? `Your wallet has ${amountText(balance, m.decimals)} ${m.symbol}.`
        : null;
  const needsApproval = !isHype && !!address && total > 0n && allowance < total;
  return (
    <Box title="Get tickets" tone="gold">
      <p className="text-[13px] text-soft">
        {e.price === 0n ? "Free" : `${priceText(e.price, m)} each`} · {e.capacity - e.sold} left{e.perWallet ? ` · up to ${e.perWallet} per wallet` : ""}
        {held ? ` · you hold ${held}` : ""}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {[1, 2, 3, 4].filter((x) => x <= Math.max(1, limit)).map((x) => (
          <button key={x} type="button" onClick={() => setCount(x)} className={`chip cursor-pointer ${n === x ? "border-gold/60 text-gold" : "text-muted hover:text-soft"}`}>
            {x}
          </button>
        ))}
        <span className="num ml-auto text-[13px] text-text">{total === 0n ? "Free" : `${amountText(total, m.decimals)} ${m.symbol}`}</span>
      </div>
      {!address ? (
        <button type="button" onClick={() => void ensure().catch((err) => setConnectErr(explain(err)))} className="btn btn-gold h-11 w-full">
          Connect wallet to get tickets
        </button>
      ) : needsApproval && !problem ? (
        <button
          type="button"
          onClick={() =>
            void approve.run(
              (w) => w({ address: e.token, abi: erc20Abi, functionName: "approve", args: [SITE.addresses.tickets as Address, total], chainId: ELYSIUM.id }),
              `${m.symbol} approved. Now get your tickets.`,
            )
          }
          disabled={!!approve.busy}
          className="btn btn-gold h-11 w-full"
        >
          {approve.busy ?? `Approve ${amountText(total, m.decimals)} ${m.symbol}`}
        </button>
      ) : (
        <button
          type="button"
          onClick={() =>
            void buy.run(
              (w) => w({ ...tickets, functionName: "buy", args: [e.id, BigInt(n)], value: isHype ? total : undefined }),
              n === 1 ? "You have a ticket. It's listed under your tickets." : `You have ${n} tickets. They're listed under your tickets.`,
            )
          }
          disabled={!!problem || !!buy.busy}
          className="btn btn-gold h-11 w-full"
        >
          {buy.busy ?? (n === 1 ? "Get 1 ticket" : `Get ${n} tickets`)}
        </button>
      )}
      {problem && !buy.busy && <p className="text-[12px] text-muted">{problem}</p>}
      {connectErr && <p className="text-[12px] text-amber">{connectErr}</p>}
      {e.price > 0n && (
        <p className="text-[11.5px] leading-relaxed text-muted">
          Your money stays in the contract until the event is over. If it&apos;s cancelled, you get the full price back.
        </p>
      )}
    </Box>
  );
}

/** The connected wallet's tickets for this event, with reports and refunds for all of them at once. */
function Held({ e, m, list, t, mine }: { e: Ev; m: TokenMeta; list: Ticket[]; t: number; mine: Send }) {
  if (!list.length) return null;
  const toRefund = list.filter((k) => refundable(e, k) > 0n);
  const toReport = e.price > 0n && canReport(e, t) ? list.filter((k) => !k.used && !k.reported) : [];
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">Your tickets · {list.length}</span>
      <div className="divide-y divide-line border border-line">
        {list.map((k) => {
          const s = ticketStatus(e, k);
          return (
            <Link key={k.id.toString()} href={`/t/${k.id}`} className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-panel-2">
              <span className="num text-[13px] text-text">Ticket #{k.id.toString()}</span>
              <span className="flex items-center gap-3">
                <span className={`chip ${toneClass[s.tone]}`}>{s.text}</span>
                <span className="num text-[12px] text-sea">Open ›</span>
              </span>
            </Link>
          );
        })}
      </div>
      <p className="text-[12px] text-muted">Open a ticket to show its pass at the door, give it away, resell it{e.returnUntil ? " or return it" : ""}.</p>
      {toRefund.length > 0 && (
        <button
          type="button"
          onClick={() =>
            void mine.run(
              (w) => w({ ...tickets, functionName: "refund", args: [toRefund.map((k) => k.id)] }),
              `${priceText(e.price * BigInt(toRefund.length), m)} is back in your wallet.`,
            )
          }
          disabled={!!mine.busy}
          className="btn btn-gold h-11 w-full"
        >
          {mine.busy ?? `Refund ${toRefund.length === 1 ? "my ticket" : `my ${toRefund.length} tickets`} · ${amountText(e.price * BigInt(toRefund.length), m.decimals)} ${m.symbol}`}
        </button>
      )}
      {toReport.length > 0 && <ReportBox e={e} list={toReport} mine={mine} />}
    </div>
  );
}

function ReportBox({ e, list, mine }: { e: Ev; list: Ticket[]; mine: Send }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="space-y-2 border border-amber/50 bg-panel-2 p-3.5">
      <span className="label block !text-amber">Didn&apos;t happen as promised?</span>
      <p className="text-[12.5px] text-soft">
        Until {whenText(reportEnds(e))}, holders who weren&apos;t checked in can report the event. If tickets reporting reach half of those sold, the organiser is paid only for
        tickets that were checked in, and everyone else gets the price back. So far: {e.reports} of {e.sold}.
      </p>
      {!sure ? (
        <button type="button" onClick={() => setSure(true)} className="btn h-10 w-full border-amber/60 text-amber">
          Report the event
        </button>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              void mine
                .run((w) => w({ ...tickets, functionName: "report", args: [list.map((k) => k.id)] }), `Reported with ${list.length === 1 ? "your ticket" : `your ${list.length} tickets`}.`)
                .then(() => setSure(false))
            }
            disabled={!!mine.busy}
            className="btn h-10 flex-1 border-amber/60 text-amber"
          >
            {mine.busy ?? `Yes, report with ${list.length === 1 ? "my ticket" : `${list.length} tickets`}`}
          </button>
          <button type="button" onClick={() => setSure(false)} className="btn h-10">
            Back
          </button>
        </div>
      )}
    </div>
  );
}

/** Tickets other holders are reselling here, at face value or less. */
function Resale({ e, m, list, t, resale }: { e: Ev; m: TokenMeta; list: Ticket[]; t: number; resale: Send }) {
  const { address } = useAccount();
  const names = useNames(list.map((k) => k.owner));
  if (!list.length || e.state !== STATE.Open || (!!t && t >= e.endsAt)) return null;
  const isOrg = same(address, e.organiser);
  const cheapest = [...list].sort((a, b) => (a.listPrice < b.listPrice ? -1 : a.listPrice > b.listPrice ? 1 : 0));
  return (
    <div className="panel space-y-3 p-4 sm:p-5">
      <span className="label block">Resale · {list.length}</span>
      <div className="divide-y divide-line border border-line">
        {cheapest.map((k) => (
          <div key={k.id.toString()} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3.5 py-2.5">
            <span className="num min-w-0 truncate text-[12.5px] text-soft">
              #{k.id.toString()} · {names(k.owner) ?? short(k.owner)}
            </span>
            <button
              type="button"
              onClick={() =>
                void resale.run(
                  (w) => w({ ...tickets, functionName: "buyListed", args: [k.id], value: e.token === HYPE ? k.listPrice : undefined }),
                  `Ticket #${k.id} is yours.`,
                )
              }
              disabled={!!resale.busy || !address || isOrg}
              className="btn h-9"
            >
              {resale.busy ?? `Buy · ${priceText(k.listPrice, m)}`}
            </button>
          </div>
        ))}
      </div>
      <p className="text-[12px] text-muted">
        Resales here can&apos;t be above face value, and the seller is paid at once with no fee.
        {e.token !== HYPE ? " Coin resales need an approval first, on the ticket's own page." : ""}
      </p>
    </div>
  );
}

/** What the contract guarantees for this event. */
function Guarantees({ e, m, mounted }: { e: Ev; m: TokenMeta; mounted: boolean }) {
  const lines =
    e.price === 0n
      ? [
          "Tickets are free: there's no money held, so nothing to refund or report.",
          "Each ticket gets in once, checked against a pass the holder's wallet signs.",
          "Tickets can be given away to another wallet.",
        ]
      : [
          `Ticket money (${priceText(e.price, m)} each) stays in the contract until the event is over.`,
          `Holders can report it until ${mounted ? whenText(reportEnds(e)) : "…"}. If half the tickets report, the organiser is paid only for tickets that were checked in.`,
          "If the organiser cancels, every holder gets the full price back.",
          "Tickets can be given away, or resold here for at most what they cost.",
        ];
  return (
    <div className="panel space-y-2 p-4 sm:p-5">
      <span className="label block">{e.price === 0n ? "How it works" : "How your money is held"}</span>
      <ul className="space-y-1.5 text-[13px] leading-relaxed text-soft">
        {lines.map((l) => (
          <li key={l} className="flex gap-2.5">
            <span className="num text-gold">›</span>
            {l}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The organiser's tools: door wallets, and calling it off. */
function OrganiserBox({ e, org }: { e: Ev; org: Send }) {
  const [doorIn, setDoorIn] = useState("");
  const [sure, setSure] = useState(false);
  const door = useWalletInput(doorIn);
  const isDoor = useIsDoor(e.id, door.address);
  const set = (allowed: boolean) =>
    void org
      .run((w) => w({ ...tickets, functionName: "setDoor", args: [e.id, door.address!, allowed] }), allowed ? "That wallet can now check tickets in." : "That wallet can no longer check tickets in.")
      .then((r) => r && setDoorIn(""));
  return (
    <Box title="Organiser">
      <span className="label block">Door wallets</span>
      <p className="text-[12.5px] text-muted">You can always check tickets in. Add the wallets of anyone helping on the door.</p>
      <input
        value={doorIn}
        onChange={(ev) => setDoorIn(ev.target.value.trim())}
        placeholder="0x… or name.ely"
        aria-label="door wallet"
        spellCheck={false}
        className="num h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
      />
      <button type="button" onClick={() => set(!isDoor)} disabled={!door.address || !!org.busy} className="btn h-10 w-full">
        {org.busy ?? (door.address && isDoor ? "Remove from the door" : "Add to the door")}
      </button>
      <div className="border-t border-line pt-2.5">
        {!sure ? (
          <button type="button" onClick={() => setSure(true)} disabled={!!org.busy} className="btn h-10 w-full">
            Cancel the event
          </button>
        ) : (
          <div className="space-y-2">
            <p className="text-[12.5px] text-amber">It ends for good, and every holder can take back the full price{e.returnUntil ? "; you keep the return fees" : ""}.</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void org.run((w) => w({ ...tickets, functionName: "cancel", args: [e.id] }), "Cancelled. Holders can take back the price.").then(() => setSure(false))}
                disabled={!!org.busy}
                className="btn h-10 flex-1 border-amber/60 text-amber"
              >
                {org.busy ?? "Yes, cancel it"}
              </button>
              <button type="button" onClick={() => setSure(false)} className="btn h-10">
                Back
              </button>
            </div>
          </div>
        )}
      </div>
    </Box>
  );
}

/** Anyone can close the event once the report window is over. */
function CloseBox({ e, m, close }: { e: Ev; m: TokenMeta; close: Send }) {
  const fails = failing(e);
  const toOrg = fails ? e.funds - e.price * BigInt(e.sold - e.checkedIn) : e.funds;
  const fee = e.token === HYPE ? (toOrg * BigInt(e.feeBps)) / 10_000n : 0n;
  return (
    <Box title={fails ? "Reported by half the tickets" : "Ready to pay out"} tone={fails ? "amber" : "gold"}>
      <p className="text-[13px] text-soft">
        {fails
          ? `${e.reports} of ${e.sold} tickets reported it. Closing pays the organiser ${amountText(toOrg - fee, m.decimals)} ${m.symbol} for the ${e.checkedIn} checked in, and opens refunds for the rest.`
          : `${amountText(toOrg - fee, m.decimals)} ${m.symbol} goes to the organiser${fee > 0n ? ` (after the ${e.feeBps / 100}% fee)` : ""}. Anyone can press this; whoever does gets nothing.`}
      </p>
      <button
        type="button"
        onClick={() => void close.run((w) => w({ ...tickets, functionName: "close", args: [e.id] }), fails ? "Closed. Holders who weren't checked in can take back the price." : "Paid to the organiser.")}
        disabled={!!close.busy}
        className="btn btn-gold h-11 w-full"
      >
        {close.busy ?? (fails ? "Close and open refunds" : "Pay the organiser")}
      </button>
    </Box>
  );
}

/** Payments the connected wallet didn't accept wait in the contract until it withdraws them. */
export function OwedBox({ token, m }: { token: Address; m: TokenMeta }) {
  const { address } = useAccount();
  const [owed] = useOwed(address, [token]);
  const w = useSend();
  if (!address || !owed?.amount) return w.msg ? <Note msg={w.msg} /> : null;
  return (
    <Box title="Waiting for you" tone="amber">
      <p className="text-[12.5px] text-muted">
        {amountText(owed.amount, m.decimals)} {m.symbol} couldn&apos;t be pushed to your wallet, so it&apos;s kept for you here.
      </p>
      <button type="button" onClick={() => void w.run((x) => x({ ...tickets, functionName: "withdraw", args: [address, [token]] }), "Withdrawn.")} disabled={!!w.busy} className="btn h-10 w-full">
        {w.busy ?? "Withdraw"}
      </button>
      <Note msg={w.msg} />
    </Box>
  );
}


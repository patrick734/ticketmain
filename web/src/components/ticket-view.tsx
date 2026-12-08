"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import type { Address } from "viem";
import { useAccount, useReadContract, useSignMessage } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { tickets, useNames, ZERO } from "@/lib/coins";
import { short } from "@/lib/format";
import { explain, useMounted, useNow, useReadyWallet } from "@/lib/hooks";
import {
  HYPE,
  STATE,
  amountText,
  canMove,
  canReport,
  canReturn,
  passCode,
  passMessage,
  priceText,
  refundable,
  reportEnds,
  returnRefund,
  same,
  ticketStatus,
  toUnits,
  toneClass,
  useEvent,
  useTicket,
  useTokenMeta,
  useWalletInput,
  whenText,
  type Ev,
  type Ticket,
  type TokenMeta,
} from "@/lib/tickets";
import { Box, Fact, OwedBox } from "./event-view";
import { Note, until, useSend } from "./send";

type Send = ReturnType<typeof useSend>;

/** One ticket: its pass for the door, and what its holder can do with it. */
export function TicketView({ id }: { id: bigint }) {
  const { address } = useAccount();
  const now = useNow();
  const mounted = useMounted();
  const { t: k, loading } = useTicket(id);
  const { e } = useEvent(k?.eventId ?? 0n);
  const names = useNames(k && k.owner !== ZERO ? [k.owner] : []);
  const meta = useTokenMeta(e ? [e.token] : []);
  const act = useSend();
  if (!IS_LIVE) return <p className="panel p-5 text-[14px] text-soft">Tickets appear here once the contract is live.</p>;
  if (loading) return <p className="panel p-5 text-[14px] text-muted">Loading ticket #{id.toString()}…</p>;
  if (!k) return <p className="panel p-5 text-[14px] text-soft">There&apos;s no ticket #{id.toString()}.</p>;
  if (!e) return <p className="panel p-5 text-[14px] text-muted">Loading its event…</p>;

  const m = meta(e.token);
  const t = mounted ? now : 0;
  const st = ticketStatus(e, k);
  const mine = same(address, k.owner);
  const live = k.owner !== ZERO && !k.used && !k.refunded && e.state === STATE.Open;

  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="label">Ticket #{k.id.toString()}</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[30px]">
              <Link href={`/e/${e.id}`} className="hover:text-gold">
                {e.title}
              </Link>
            </h1>
            <p className="num mt-1 text-[12px] text-muted">
              {k.owner === ZERO ? (
                "returned to the organiser"
              ) : (
                <>
                  held by{" "}
                  <Link href={`/wallet/${k.owner}`} className="text-soft hover:text-sea">
                    {(names(k.owner) ?? short(k.owner)) + (mine ? " (you)" : "")}
                  </Link>
                </>
              )}
            </p>
          </div>
          <span className={`chip ${toneClass[st.tone]}`}>
            <span className="dot !h-1.5 !w-1.5" />
            {st.text}
          </span>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Fact label="Starts" value={mounted ? whenText(e.startsAt) : "…"} />
          <Fact label="Where" value={e.place || "Not given"} title={e.place} />
          <Fact label="Face value" value={priceText(e.price, m)} />
          <Fact label="Event" value={`#${e.id}`} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-4">
          {mine && live && <PassBox k={k} e={e} t={t} />}
          {mine && k.used && (
            <Box title="Checked in" tone="gold">
              <p className="text-[13px] text-soft">This ticket was used to get in. Enjoy the event.</p>
            </Box>
          )}
          {!mine && k.listed && live && canMove(e, t) && <BuyListed k={k} e={e} m={m} act={act} />}
        </div>
        <div className="space-y-4 empty:hidden">
          <Note msg={act.msg} />
          {mine && live && canMove(e, t) && <GiveBox k={k} act={act} />}
          {mine && live && e.price > 0n && canMove(e, t) && <ListBox k={k} e={e} m={m} act={act} />}
          {mine && live && e.price > 0n && canReturn(e, t) && <ReturnBox k={k} e={e} m={m} t={t} act={act} />}
          {mine && live && e.price > 0n && !k.reported && canReport(e, t) && (
            <Box title="Didn't happen as promised?" tone="amber">
              <p className="text-[12.5px] text-soft">
                You weren&apos;t checked in. Until {whenText(reportEnds(e))} you can report the event; if half the tickets report it, everyone not checked in gets the price back.
              </p>
              <button
                type="button"
                onClick={() => void act.run((w) => w({ ...tickets, functionName: "report", args: [[k.id]] }), "Reported.")}
                disabled={!!act.busy}
                className="btn h-10 w-full border-amber/60 text-amber"
              >
                {act.busy ?? "Report the event"}
              </button>
            </Box>
          )}
          {mine && refundable(e, k) > 0n && (
            <Box title="Refund" tone="gold">
              <p className="text-[13px] text-soft">{e.state === STATE.Cancelled ? "The organiser cancelled." : "The event was reported by half its tickets."} You get the full price back.</p>
              <button
                type="button"
                onClick={() => void act.run((w) => w({ ...tickets, functionName: "refund", args: [[k.id]] }), `${priceText(e.price, m)} is back in your wallet.`)}
                disabled={!!act.busy}
                className="btn btn-gold h-11 w-full"
              >
                {act.busy ?? `Refund ${priceText(e.price, m)}`}
              </button>
            </Box>
          )}
          <OwedBox token={e.token} m={m} />
        </div>
      </div>
    </div>
  );
}

/** The holder signs a pass with their wallet; the door checks the signature against the ticket's holder. */
function PassBox({ k, e, t }: { k: Ticket; e: Ev; t: number }) {
  const { signMessageAsync } = useSignMessage();
  const { ensure } = useReadyWallet();
  const [pass, setPass] = useState<{ code: string; at: number; img: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const valid = pass && t && t < pass.at + SITE.event.passSeconds;
  useEffect(() => {
    if (pass && t && t >= pass.at + SITE.event.passSeconds) setPass(null);
  }, [pass, t]);
  const show = async () => {
    setErr(null);
    setBusy(true);
    try {
      await ensure();
      const at = Math.floor(Date.now() / 1000);
      const sig = await signMessageAsync({ message: passMessage(k.id, at) });
      const code = passCode(k.id, at, sig);
      const img = await QRCode.toDataURL(code, { margin: 1, width: 320, errorCorrectionLevel: "M", color: { dark: "#000000", light: "#ffffff" } });
      setPass({ code, at, img });
    } catch (x) {
      setErr(explain(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Box title="Your pass for the door" tone="gold">
      {valid ? (
        <div className="space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={pass.img} alt={`Check-in pass for ticket ${k.id}`} className="mx-auto block w-full max-w-[320px] bg-white p-2" />
          <p className="num text-center text-[12px] text-soft">
            Ticket #{k.id.toString()} · valid {until(pass.at + SITE.event.passSeconds, t).replace(/^in /, "for ")}
          </p>
          <div className="flex gap-2">
            <p className="num min-w-0 flex-1 truncate border border-line bg-panel-2 px-3 py-2 text-[11px] text-muted" aria-label="pass code">
              {pass.code}
            </p>
            <button
              type="button"
              onClick={() =>
                void navigator.clipboard
                  .writeText(pass.code)
                  .then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  })
                  .catch(() => {})
              }
              className="btn h-9"
            >
              {copied ? "Copied" : "Copy"}
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-[13px] text-soft">
            At the door, show a pass signed by your wallet. It proves you hold this ticket, costs nothing, and is valid for {SITE.event.passSeconds / 60} minutes; make a new one
            whenever you need it.
          </p>
          <button type="button" onClick={() => void show()} disabled={busy} className="btn btn-gold h-11 w-full">
            {busy ? "Sign in your wallet…" : "Show my pass"}
          </button>
        </>
      )}
      {err && <p className="text-[12px] text-amber">{err}</p>}
      <p className="text-[11.5px] leading-relaxed text-muted">
        Doors open {SITE.event.doorsOpenHours} hours before the start. Each ticket gets in once. A shared wallet can&apos;t sign passes: give the ticket to a personal wallet first.
      </p>
    </Box>
  );
}

function GiveBox({ k, act }: { k: Ticket; act: Send }) {
  const [toIn, setToIn] = useState("");
  const to = useWalletInput(toIn);
  const problem = !toIn ? null : to.looking ? "Looking up the wallet…" : !to.address ? "Enter a 0x… wallet or a name.ely." : same(to.address, k.owner) ? "That's your own wallet." : null;
  return (
    <Box title="Give it to someone">
      <input
        value={toIn}
        onChange={(ev) => setToIn(ev.target.value.trim())}
        placeholder="0x… or name.ely"
        aria-label="give to"
        spellCheck={false}
        className="num h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
      />
      <button
        type="button"
        onClick={() => void act.run((w) => w({ ...tickets, functionName: "give", args: [k.id, to.address!] }), "Given. The ticket is in their wallet now.").then((r) => r && setToIn(""))}
        disabled={!to.address || !!problem || !!act.busy}
        className="btn h-10 w-full"
      >
        {act.busy ?? "Give the ticket"}
      </button>
      {problem && <p className="text-[12px] text-muted">{problem}</p>}
    </Box>
  );
}

function ListBox({ k, e, m, act }: { k: Ticket; e: Ev; m: TokenMeta; act: Send }) {
  const [priceIn, setPriceIn] = useState(amountText(e.price, m.decimals).replace(/,/g, ""));
  const price = toUnits(priceIn, m.decimals, true);
  const problem = price === undefined ? "Enter a price." : price > e.price ? `At most face value: ${priceText(e.price, m)}.` : null;
  if (k.listed)
    return (
      <Box title="For resale">
        <p className="text-[13px] text-soft">Listed for {priceText(k.listPrice, m)}. It&apos;s still yours until someone buys it.</p>
        <button type="button" onClick={() => void act.run((w) => w({ ...tickets, functionName: "unlist", args: [k.id] }), "Taken off resale.")} disabled={!!act.busy} className="btn h-10 w-full">
          {act.busy ?? "Take it off resale"}
        </button>
      </Box>
    );
  return (
    <Box title="Resell it">
      <div className="flex items-center gap-2">
        <input
          value={priceIn}
          onChange={(ev) => setPriceIn(ev.target.value)}
          inputMode="decimal"
          aria-label="resale price"
          className="num h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60"
        />
        <span className="num w-20 flex-none truncate text-[13px] text-soft">{m.symbol}</span>
      </div>
      <button
        type="button"
        onClick={() => void act.run((w) => w({ ...tickets, functionName: "list", args: [k.id, price!] }), `Listed for ${priceText(price!, m)}. You're paid as soon as someone buys it.`)}
        disabled={!!problem || !!act.busy}
        className="btn h-10 w-full"
      >
        {act.busy ?? "List for resale"}
      </button>
      {problem && <p className="text-[12px] text-muted">{problem}</p>}
      <p className="text-[11.5px] text-muted">Up to face value. You&apos;re paid the moment it sells, with no fee; until then you can still use or give it.</p>
    </Box>
  );
}

function ReturnBox({ k, e, m, t, act }: { k: Ticket; e: Ev; m: TokenMeta; t: number; act: Send }) {
  const [sure, setSure] = useState(false);
  const back = returnRefund(e);
  return (
    <Box title="Return it">
      <p className="text-[13px] text-soft">
        Until {whenText(e.returnUntil)} ({until(e.returnUntil, t)}) you can return it for {priceText(back, m)}
        {e.returnFeeBps ? `; the organiser keeps ${e.returnFeeBps / 100}%` : ""}.
      </p>
      {!sure ? (
        <button type="button" onClick={() => setSure(true)} disabled={!!act.busy} className="btn h-10 w-full">
          Return for {priceText(back, m)}
        </button>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void act.run((w) => w({ ...tickets, functionName: "returnTicket", args: [k.id] }), `Returned. ${priceText(back, m)} is back in your wallet.`).then(() => setSure(false))}
            disabled={!!act.busy}
            className="btn h-10 flex-1 border-amber/60 text-amber"
          >
            {act.busy ?? "Yes, return it"}
          </button>
          <button type="button" onClick={() => setSure(false)} className="btn h-10">
            Back
          </button>
        </div>
      )}
    </Box>
  );
}

/** Buying a ticket someone listed, with an approval first for coins. */
function BuyListed({ k, e, m, act }: { k: Ticket; e: Ev; m: TokenMeta; act: Send }) {
  const { address } = useAccount();
  const { ensure } = useReadyWallet();
  const [connectErr, setConnectErr] = useState<string | null>(null);
  const isHype = e.token === HYPE;
  const allowQ = useReadContract({
    address: e.token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [address ?? ZERO, SITE.addresses.tickets as Address],
    chainId: ELYSIUM.id,
    query: { enabled: !!address && !isHype },
  });
  const needsApproval = !isHype && !!address && k.listPrice > 0n && ((allowQ.data as bigint | undefined) ?? 0n) < k.listPrice;
  const isOrg = same(address, e.organiser);
  return (
    <Box title="For resale" tone="gold">
      <p className="text-[13px] text-soft">
        The holder is selling it for <b className="text-gold">{priceText(k.listPrice, m)}</b> (face value {priceText(e.price, m)}). It moves to your wallet as you pay.
      </p>
      {!address ? (
        <button type="button" onClick={() => void ensure().catch((x) => setConnectErr(explain(x)))} className="btn btn-gold h-11 w-full">
          Connect wallet to buy
        </button>
      ) : isOrg ? (
        <p className="text-[12px] text-muted">Organisers can&apos;t buy their own event&apos;s tickets.</p>
      ) : needsApproval ? (
        <button
          type="button"
          onClick={() =>
            void act.run(
              (w) => w({ address: e.token, abi: erc20Abi, functionName: "approve", args: [SITE.addresses.tickets as Address, k.listPrice], chainId: ELYSIUM.id }),
              `${m.symbol} approved. Now buy it.`,
            )
          }
          disabled={!!act.busy}
          className="btn btn-gold h-11 w-full"
        >
          {act.busy ?? `Approve ${amountText(k.listPrice, m.decimals)} ${m.symbol}`}
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void act.run((w) => w({ ...tickets, functionName: "buyListed", args: [k.id], value: isHype ? k.listPrice : undefined }), `Ticket #${k.id} is yours.`)}
          disabled={!!act.busy}
          className="btn btn-gold h-11 w-full"
        >
          {act.busy ?? `Buy for ${priceText(k.listPrice, m)}`}
        </button>
      )}
      {connectErr && <p className="text-[12px] text-amber">{connectErr}</p>}
    </Box>
  );
}

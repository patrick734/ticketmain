"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { isAddress, parseEventLogs, type Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { ticketsAbi } from "@/lib/abis";
import { tickets } from "@/lib/coins";
import { explain, useReadyWallet } from "@/lib/hooks";
import { HOUR, HYPE, hoursText, priceText, textBytes, toUnits, useTokenMeta, whenText } from "@/lib/tickets";
import { Note, chip, useSend } from "./send";

const input = "h-10 w-full border border-line bg-panel-2 px-3 text-[13.5px] outline-none focus:border-gold/60";

function Chips<T extends number>({ label, options, value, set, text }: { label: string; options: readonly T[]; value: T; set: (v: T) => void; text: (v: T) => string }) {
  return (
    <div className="space-y-1.5">
      <span className="label block">{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o} type="button" onClick={() => set(o)} className={chip(value === o)}>
            {text(o)}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Set up an event: what and where, when, the price in HYPE or a coin, how many tickets, and the return policy. */
export function EventForm() {
  const router = useRouter();
  const { address } = useAccount();
  const C = SITE.event;
  const [title, setTitle] = useState("");
  const [place, setPlace] = useState("");
  const [about, setAbout] = useState("");
  const [startIn, setStartIn] = useState("");
  const [length, setLength] = useState<number>(C.defaultLength);
  const [coinMode, setCoinMode] = useState<"hype" | "coin">("hype");
  const [coinIn, setCoinIn] = useState("");
  const [priceIn, setPriceIn] = useState("");
  const [capIn, setCapIn] = useState("50");
  const [perWallet, setPerWallet] = useState<number>(2);
  const [salesClose, setSalesClose] = useState<number>(0);
  const [returns, setReturns] = useState<number>(-1); // -1 = no returns; otherwise the fee in percent
  const feeBps = Number((useReadContract({ ...tickets, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined) ?? 0);
  const send = useSend();
  const { ensure } = useReadyWallet();
  const [connectErr, setConnectErr] = useState<string | null>(null);

  const token: Address | undefined = coinMode === "hype" ? HYPE : isAddress(coinIn.trim()) ? (coinIn.trim() as Address) : undefined;
  const meta = useTokenMeta(token && token !== HYPE ? [token] : []);
  const m = token ? meta(token) : undefined;
  const price = m?.ok ? toUnits(priceIn, m.decimals, true) : undefined;
  const capacity = /^\d{1,6}$/.test(capIn.trim()) ? Number(capIn.trim()) : 0;
  const startMs = startIn ? new Date(startIn).getTime() : NaN;
  const startsAt = Number.isFinite(startMs) ? Math.floor(startMs / 1000) : 0;
  const salesEnd = startsAt - salesClose * HOUR;
  const now = Math.floor(Date.now() / 1000);
  const sym = m?.ok ? m.symbol : "";

  const problem = !IS_LIVE
    ? "Tickets isn't live yet."
    : !title.trim()
      ? "Give the event a name."
      : textBytes(title.trim()) > C.maxTitle
        ? `Keep the name to ${C.maxTitle} characters.`
        : textBytes(place.trim()) > C.maxPlace
          ? `Keep the place to ${C.maxPlace} characters.`
          : textBytes(about.trim()) > C.maxAbout
            ? `Keep the description to ${C.maxAbout} characters.`
            : !startsAt
              ? "Choose when it starts."
              : salesEnd <= now + 60
                ? "Choose a start further ahead: sales would already be closed."
                : startsAt > now + 365 * 86_400
                  ? "Choose a start within a year."
                  : coinMode === "coin" && !token
                    ? "Paste the coin's address."
                    : !m?.ok
                      ? "That address isn't a coin on Elysium."
                      : price === undefined
                        ? "Enter the price (0 for free)."
                        : capacity < 1 || capacity > C.maxCapacity
                          ? `Choose 1 to ${C.maxCapacity.toLocaleString("en-US")} tickets.`
                          : perWallet > capacity
                            ? "The per-wallet limit is more than the number of tickets."
                            : null;

  const create = () =>
    send
      .run(
        (w) =>
          w({
            ...tickets,
            functionName: "create",
            args: [
              {
                token: token!,
                price: price!,
                capacity,
                perWallet,
                salesEnd,
                startsAt,
                endsAt: startsAt + length * HOUR,
                returnUntil: returns >= 0 ? salesEnd : 0,
                returnFeeBps: returns >= 0 ? returns * 100 : 0,
                title: title.trim(),
                place: place.trim(),
                about: about.trim(),
              },
            ],
          }),
        "Your event is up. Opening it…",
      )
      .then((r) => {
        if (!r) return;
        const ev = parseEventLogs({ abi: ticketsAbi, logs: r.logs, eventName: "Created" })[0];
        if (ev) router.push(`/e/${ev.args.id}`);
      });
  const connect = async () => {
    try {
      await ensure();
    } catch (e) {
      setConnectErr(explain(e));
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <span className="label block">Event</span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Elysium builders night" aria-label="title" className={`mt-1.5 ${input}`} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <span className="label block">Where (optional)</span>
          <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Venue and city, or an online link" aria-label="place" className={`mt-1.5 ${input}`} />
        </div>
        <div>
          <span className="label block">Starts (your time)</span>
          <input type="datetime-local" value={startIn} onChange={(e) => setStartIn(e.target.value)} aria-label="starts" className={`num mt-1.5 ${input}`} />
        </div>
      </div>
      <div>
        <span className="label block">About (optional)</span>
        <textarea
          value={about}
          onChange={(e) => setAbout(e.target.value)}
          rows={2}
          placeholder="What happens, who it's for, anything people should bring."
          aria-label="about"
          className="mt-1.5 w-full resize-y border border-line bg-panel-2 px-3 py-2 text-[13.5px] leading-relaxed outline-none focus:border-gold/60"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Chips label="Lasts" options={C.lengths} value={length} set={setLength} text={hoursText} />
        <Chips label="Sales close" options={C.salesCloseHours} value={salesClose} set={setSalesClose} text={(h) => (h === 0 ? "When it starts" : `${hoursText(h)} before`)} />
      </div>

      <div className="space-y-1.5">
        <span className="label block">Price per ticket</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setCoinMode("hype")} className={chip(coinMode === "hype")}>
            HYPE
          </button>
          <button type="button" onClick={() => setCoinMode("coin")} className={chip(coinMode === "coin")}>
            Another coin
          </button>
        </div>
        {coinMode === "coin" && <input value={coinIn} onChange={(e) => setCoinIn(e.target.value.trim())} placeholder="0x… coin address" aria-label="coin" spellCheck={false} className={`num ${input}`} />}
        <div className="flex items-center gap-2">
          <input value={priceIn} onChange={(e) => setPriceIn(e.target.value)} placeholder="0 for free" inputMode="decimal" aria-label="price" className={`num ${input}`} />
          <span className="num w-24 flex-none truncate text-[13px] text-soft">{sym || "—"}</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <span className="label block">Tickets</span>
          <div className="flex flex-wrap items-center gap-2">
            {C.capacities.map((n) => (
              <button key={n} type="button" onClick={() => setCapIn(String(n))} className={chip(capacity === n)}>
                {n}
              </button>
            ))}
            <input
              value={capIn}
              onChange={(e) => setCapIn(e.target.value.replace(/\D/g, "").slice(0, 6))}
              inputMode="numeric"
              aria-label="capacity"
              className="num h-8 w-20 border border-line bg-panel-2 px-2 text-[13px] outline-none focus:border-gold/60"
            />
          </div>
        </div>
        <Chips label="Per wallet" options={C.perWallet} value={perWallet} set={setPerWallet} text={(n) => (n === 0 ? "No limit" : String(n))} />
      </div>

      <div className="space-y-1.5">
        <span className="label block">Returns</span>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setReturns(-1)} className={chip(returns < 0)}>
            No returns
          </button>
          {C.returnFees.map((f) => (
            <button key={f} type="button" onClick={() => setReturns(f)} className={chip(returns === f)}>
              {f === 0 ? "Free returns" : `${f}% fee`}
            </button>
          ))}
        </div>
      </div>

      {!problem && m && price !== undefined && (
        <div className="border border-line bg-panel-2 px-3.5 py-3 text-[13px] leading-relaxed text-soft">
          {capacity} tickets at <b className="text-gold">{priceText(price, m)}</b>
          {perWallet ? `, up to ${perWallet} per wallet` : ""}, on sale until {whenText(salesEnd)}.{" "}
          {returns < 0
            ? "No returns."
            : `Holders can return tickets until then${returns ? ` for ${100 - returns}% back` : " for the full price"}.`}{" "}
          Ticket money is held until the event is over and {SITE.event.reportDays} days have passed with fewer than half the tickets reporting it; then
          anyone can pay you. If you cancel, every holder gets the full price back.{" "}
          {price > 0n && token === HYPE ? `${feeBps / 100}% of what's paid to you goes to the fee vault.` : "No fee."}
        </div>
      )}

      {!address ? (
        <button type="button" onClick={() => void connect()} className="btn btn-gold h-11 w-full">
          Connect wallet
        </button>
      ) : (
        <button type="button" onClick={() => void create()} disabled={!!problem || !!send.busy} className="btn btn-gold h-11 w-full">
          {send.busy ?? "Put tickets on sale"}
        </button>
      )}
      {problem && !send.busy && <p className="text-[12px] text-muted">{problem}</p>}
      {connectErr && <p className="text-[12px] text-amber">{connectErr}</p>}
      <Note msg={send.msg} />
    </div>
  );
}

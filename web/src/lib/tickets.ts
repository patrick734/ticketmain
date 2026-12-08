"use client";

import { formatUnits, parseUnits, type Address, type Hex } from "viem";
import { useReadContract, useReadContracts } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { elyResolverAbi, erc20Abi } from "./abis";
import { tickets, ZERO } from "./coins";

export const HYPE = ZERO;
export const BPS = 10_000;
export const HOUR = 3600;
export const DAY = 86_400;

/** The contract's states: open (selling, or held until it's paid out), cancelled, failed (reported), paid. */
export const STATE = { Open: 0, Cancelled: 1, Failed: 2, Paid: 3 } as const;

export type Ev = {
  id: bigint;
  organiser: Address;
  token: Address; // ZERO = HYPE
  price: bigint;
  funds: bigint;
  capacity: number;
  sold: number;
  checkedIn: number;
  reports: number;
  perWallet: number;
  feeBps: number;
  returnFeeBps: number;
  createdAt: number;
  salesEnd: number;
  startsAt: number;
  endsAt: number;
  returnUntil: number;
  closedAt: number;
  state: number;
  title: string;
  place: string;
  about: string;
};

export type Ticket = {
  id: bigint;
  eventId: bigint;
  owner: Address; // ZERO once returned
  listPrice: bigint;
  listed: boolean;
  used: boolean;
  reported: boolean;
  refunded: boolean;
};

type RawEv = Omit<Ev, "id">;
type RawTicket = Omit<Ticket, "id">;

export const toEv = (id: bigint, r: RawEv): Ev => ({
  id,
  organiser: r.organiser,
  token: r.token,
  price: r.price,
  funds: r.funds,
  capacity: Number(r.capacity),
  sold: Number(r.sold),
  checkedIn: Number(r.checkedIn),
  reports: Number(r.reports),
  perWallet: Number(r.perWallet),
  feeBps: Number(r.feeBps),
  returnFeeBps: Number(r.returnFeeBps),
  createdAt: Number(r.createdAt),
  salesEnd: Number(r.salesEnd),
  startsAt: Number(r.startsAt),
  endsAt: Number(r.endsAt),
  returnUntil: Number(r.returnUntil),
  closedAt: Number(r.closedAt),
  state: Number(r.state),
  title: r.title,
  place: r.place,
  about: r.about,
});

export const toTicket = (id: bigint, r: RawTicket): Ticket => ({
  id,
  eventId: BigInt(r.eventId),
  owner: r.owner,
  listPrice: r.listPrice,
  listed: r.listed,
  used: r.used,
  reported: r.reported,
  refunded: r.refunded,
});

const REPORT = SITE.event.reportDays * DAY;

// The stages of an open event by the viewer's clock (0 before the page has one).
export const onSale = (e: Ev, now: number) => e.state === STATE.Open && (!now || now < e.salesEnd);
export const soldOut = (e: Ev) => e.sold >= e.capacity;
export const canReturn = (e: Ev, now: number) => e.state === STATE.Open && e.returnUntil > 0 && !!now && now < e.returnUntil;
export const doorsOpen = (e: Ev, now: number) => e.state === STATE.Open && !!now && now + SITE.event.doorsOpenHours * HOUR >= e.startsAt && now < e.endsAt;
export const canReport = (e: Ev, now: number) => e.state === STATE.Open && !!now && now >= e.startsAt && now < e.endsAt + REPORT;
export const canMove = (e: Ev, now: number) => e.state === STATE.Open && (!now || now < e.endsAt);
export const canClose = (e: Ev, now: number) => e.state === STATE.Open && !!now && now >= e.endsAt + REPORT;
export const reportEnds = (e: Ev) => e.endsAt + REPORT;
/** Holders of at least half the tickets out have reported: closing would fail the event. */
export const failing = (e: Ev) => e.sold > 0 && e.reports * 2 >= e.sold;
export const returnRefund = (e: Ev) => e.price - (e.price * BigInt(e.returnFeeBps)) / BigInt(BPS);

/** A ticket's refund right now (the event's price), or 0. */
export const refundable = (e: Ev, t: Ticket) =>
  t.owner !== ZERO && !t.refunded && (e.state === STATE.Cancelled || (e.state === STATE.Failed && !t.used)) ? e.price : 0n;

export type Tone = "gold" | "sea" | "amber" | "dim";

/** Where an event stands, in words and a colour. */
export function status(e: Ev, now: number): { text: string; tone: Tone } {
  if (e.state === STATE.Cancelled) return { text: "Cancelled · refunds open", tone: "amber" };
  if (e.state === STATE.Failed) return { text: "Reported · refunds open", tone: "amber" };
  if (e.state === STATE.Paid) return { text: "Over · organiser paid", tone: "dim" };
  if (onSale(e, now)) return soldOut(e) ? { text: "Sold out", tone: "gold" } : { text: `On sale · ${e.capacity - e.sold} left`, tone: "sea" };
  if (!now) return { text: "Sales closed", tone: "dim" };
  if (now < e.startsAt) return { text: "Sales closed · soon", tone: "sea" };
  if (now < e.endsAt) return { text: "Happening now", tone: "gold" };
  if (now < e.endsAt + REPORT) return { text: "Over · report window", tone: "sea" };
  return { text: failing(e) ? "Reported · ready to close" : "Over · ready to pay out", tone: failing(e) ? "amber" : "gold" };
}

/** Where a ticket stands. */
export function ticketStatus(e: Ev, t: Ticket): { text: string; tone: Tone } {
  if (t.owner === ZERO) return { text: "Returned", tone: "dim" };
  if (t.refunded) return { text: "Refunded", tone: "dim" };
  if (t.used) return { text: "Checked in", tone: "gold" };
  if (e.state === STATE.Cancelled || e.state === STATE.Failed) return { text: "Refund open", tone: "amber" };
  if (t.listed) return { text: "For resale", tone: "sea" };
  if (t.reported) return { text: "Reported", tone: "amber" };
  return { text: "Valid", tone: "sea" };
}

export const toneClass = { gold: "border-gold/60 text-gold", sea: "border-sea/50 text-sea", amber: "border-amber/60 text-amber", dim: "text-muted" } as const;

// ------------------------------------------------------------- check-in pass

/** What a holder's wallet signs to show it holds a ticket. The door checks the signer and the time. */
export const passMessage = (ticket: bigint, at: number) =>
  `Tickets check-in pass\nTicket #${ticket}\nContract ${SITE.addresses.tickets} (chain ${ELYSIUM.id})\nSigned at ${at}`;

/** A pass as one line of text (what the QR code holds): tix1.<ticket>.<time>.<signature>. */
export const passCode = (ticket: bigint, at: number, sig: Hex) => `tix1.${ticket}.${at}.${sig.slice(2)}`;

export function parsePass(code: string): { ticket: bigint; at: number; sig: Hex } | undefined {
  const m = code.trim().match(/^tix1\.(\d{1,18})\.(\d{9,11})\.([0-9a-fA-F]{130})$/);
  return m ? { ticket: BigInt(m[1]), at: Number(m[2]), sig: `0x${m[3]}` as Hex } : undefined;
}

// -------------------------------------------------------------------- reads

const q = { refetchInterval: 8_000 } as const;

export function useEvent(id: bigint) {
  const r = useReadContract({ ...tickets, functionName: "getEvent", args: [id], query: { enabled: IS_LIVE, retry: 1, ...q } });
  return { e: r.data ? toEv(id, r.data as RawEv) : undefined, loading: r.isLoading && IS_LIVE };
}

export function useEvents(ids: readonly bigint[]) {
  const r = useReadContract({ ...tickets, functionName: "getEvents", args: [ids], query: { enabled: IS_LIVE && ids.length > 0, refetchInterval: 15_000 } });
  const list = ((r.data as readonly RawEv[] | undefined) ?? []).map((x, i) => toEv(ids[i], x));
  return { list, loading: r.isLoading && ids.length > 0 };
}

export function useEventCount() {
  const r = useReadContract({ ...tickets, functionName: "eventCount", query: { enabled: IS_LIVE, refetchInterval: 15_000 } });
  return { count: r.data as bigint | undefined, loading: r.isLoading && IS_LIVE };
}

export function useTicket(id: bigint) {
  const r = useReadContract({ ...tickets, functionName: "getTicket", args: [id], query: { enabled: IS_LIVE, retry: 1, ...q } });
  return { t: r.data ? toTicket(id, r.data as RawTicket) : undefined, loading: r.isLoading && IS_LIVE };
}

export function useTickets(ids: readonly bigint[]) {
  const r = useReadContract({ ...tickets, functionName: "getTickets", args: [ids], query: { enabled: IS_LIVE && ids.length > 0, ...q } });
  const list = ((r.data as readonly RawTicket[] | undefined) ?? []).map((x, i) => toTicket(ids[i], x));
  return { list, loading: r.isLoading && ids.length > 0 };
}

/** An event's tickets (the first `ticketsShown`). */
export function useEventTickets(id: bigint, enabled = true) {
  const r = useReadContract({
    ...tickets,
    functionName: "eventTickets",
    args: [id, 0n, BigInt(SITE.event.ticketsShown)],
    query: { enabled: IS_LIVE && enabled, ...q },
  });
  return useTickets((r.data as readonly bigint[] | undefined) ?? []).list;
}

/** A wallet's events, newest first: ones it organises, and tickets it has held (filter by owner for ones it holds now). */
export function useWalletIds(wallet?: Address) {
  const fns = ["organisedBy", "ticketsOf"] as const;
  const r = useReadContracts({
    contracts: fns.map((functionName) => ({ ...tickets, functionName, args: [wallet ?? ZERO] as const })),
    query: { enabled: IS_LIVE && !!wallet, refetchInterval: 15_000 },
  });
  const ids = (i: number) => [...new Set(((r.data?.[i]?.result as readonly bigint[] | undefined) ?? []).map(String))].map(BigInt).reverse().slice(0, SITE.event.listed);
  return { organised: ids(0), held: ids(1), loading: r.isLoading };
}

export function useIsDoor(id: bigint, wallet?: Address) {
  const r = useReadContract({ ...tickets, functionName: "isDoor", args: [id, wallet ?? ZERO], query: { enabled: IS_LIVE && !!wallet, ...q } });
  return (r.data as boolean | undefined) ?? false;
}

export function useBought(id: bigint, wallet?: Address) {
  const r = useReadContract({ ...tickets, functionName: "boughtBy", args: [id, wallet ?? ZERO], query: { enabled: IS_LIVE && !!wallet, ...q } });
  return Number((r.data as bigint | undefined) ?? 0n);
}

/** What's waiting for a wallet (payments its wallet didn't accept), per coin. */
export function useOwed(wallet: Address | undefined, tokens: readonly Address[]) {
  const r = useReadContract({
    ...tickets,
    functionName: "owedMany",
    args: [wallet ?? ZERO, tokens],
    query: { enabled: IS_LIVE && !!wallet && tokens.length > 0, refetchInterval: 15_000 },
  });
  const v = (r.data as readonly bigint[] | undefined) ?? [];
  return tokens.map((token, i) => ({ token, amount: v[i] ?? 0n }));
}

/** An amount in a coin's own decimals, kept short. */
export function amountText(v: bigint, decimals = 18) {
  const x = Number(formatUnits(v, decimals));
  return x.toLocaleString("en-US", { maximumFractionDigits: x >= 1000 ? 2 : x >= 1 ? 4 : 6 });
}

/** A price, or "Free". */
export const priceText = (v: bigint, m: { symbol: string; decimals: number }) => (v === 0n ? "Free" : `${amountText(v, m.decimals)} ${m.symbol}`);

/** Parses a typed amount in a coin's decimals; undefined if it isn't a number that fits (0 allowed with `zero`). */
export function toUnits(text: string, decimals: number, zero = false) {
  const t = text.trim().replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined;
  try {
    const v = parseUnits(t, decimals);
    return (zero ? v >= 0n : v > 0n) && v < 2n ** 128n ? v : undefined;
  } catch {
    return undefined;
  }
}

export type TokenMeta = { symbol: string; decimals: number; ok: boolean };

/** Ticker and decimals for each coin (HYPE for the zero address). `ok` is false until the coin answers as a token. */
export function useTokenMeta(tokens: readonly Address[]) {
  const list = [...new Set(tokens.map((t) => t.toLowerCase()))].filter((t) => t !== HYPE) as Address[];
  const r = useReadContracts({
    allowFailure: true,
    contracts: list.flatMap((address) => [
      { address, abi: erc20Abi, functionName: "symbol" as const, chainId: ELYSIUM.id },
      { address, abi: erc20Abi, functionName: "decimals" as const, chainId: ELYSIUM.id },
    ]),
    query: { enabled: list.length > 0, staleTime: 300_000 },
  });
  return (t: Address): TokenMeta => {
    if (t === HYPE) return { symbol: "HYPE", decimals: 18, ok: true };
    const i = list.indexOf(t.toLowerCase() as Address);
    const sym = r.data?.[2 * i]?.result as string | undefined;
    const dec = r.data?.[2 * i + 1]?.result as number | undefined;
    return { symbol: sym ? `$${sym}` : `${t.slice(0, 6)}…`, decimals: dec ?? 18, ok: sym != null && dec != null };
  };
}

const ELY = /^[a-z0-9-]+\.ely$/i;
const HEX = /^0x[0-9a-fA-F]{40}$/;

/** A wallet typed as 0x… or name.ely. Undefined until it resolves. */
export function useWalletInput(text: string) {
  const t = text.trim();
  const label = ELY.test(t) ? t.slice(0, -4).toLowerCase() : null;
  const r = useReadContract({
    address: SITE.elyNames.resolver,
    abi: elyResolverAbi,
    functionName: "resolve",
    args: [label ?? ""],
    chainId: ELYSIUM.id,
    query: { enabled: !!label, staleTime: 60_000 },
  });
  const res = r.data as Address | undefined;
  const address = HEX.test(t) ? (t as Address) : label && res && res !== ZERO ? res : undefined;
  const looking = !!label && r.isLoading;
  return { address, looking, unknown: !!t && !looking && !address };
}

export const textBytes = (s: string) => new TextEncoder().encode(s).length;
export const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const hoursText = (h: number) => (h % 24 === 0 ? (h === 24 ? "1 day" : `${h / 24} days`) : h === 1 ? "1 hour" : `${h} hours`);

/** A date and time in the viewer's time zone. */
export const whenText = (t: number) =>
  new Date(t * 1000).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });
export const dayText = (t: number) => new Date(t * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

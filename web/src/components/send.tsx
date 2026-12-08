"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { TransactionReceipt } from "viem";
import { usePublicClient, useWriteContract } from "wagmi";
import { ELYSIUM } from "@/config/site";
import { explorerTx } from "@/lib/chain";
import { confirmed, explain, useReadyWallet } from "@/lib/hooks";

export type Msg = { text: string; tx?: string } | null;
type Hash = `0x${string}`;

/** Runs a write: wallet checks, confirmation, a message, and a refresh. Resolves to the receipt, or null if it failed. */
export function useSend() {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const run = async (send: (w: typeof writeContractAsync) => Promise<Hash>, done: string): Promise<TransactionReceipt | null> => {
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      setBusy("Confirm in your wallet…");
      const hash = await send(writeContractAsync);
      setBusy("Confirming…");
      const receipt = await confirmed(pc!, hash);
      setMsg({ text: done, tx: hash });
      await qc.invalidateQueries();
      return receipt;
    } catch (e) {
      setMsg({ text: explain(e) });
      return null;
    } finally {
      setBusy(null);
    }
  };
  return { busy, msg, run };
}

export function Note({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <p className="num text-[12px] text-soft">
      {msg.text}{" "}
      {msg.tx && (
        <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
          tx ↗
        </a>
      )}
    </p>
  );
}

/** A quick-pick chip. */
export const chip = (on: boolean) => `chip cursor-pointer ${on ? "border-gold/60 text-gold" : "text-muted hover:text-soft"}`;

/** Days, hours or minutes left until `t`, or how long ago it was. */
export function until(t: number, now: number): string {
  const s = t - now;
  const a = Math.abs(s);
  const v = a >= 86_400 ? `${Math.floor(a / 86_400)}d ${Math.floor((a % 86_400) / 3600)}h` : a >= 3600 ? `${Math.floor(a / 3600)}h ${Math.floor((a % 3600) / 60)}m` : `${Math.max(1, Math.floor(a / 60))}m`;
  return s >= 0 ? `in ${v}` : `${v} ago`;
}

export const dateText = (t: number) =>
  new Date(t * 1000).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" });

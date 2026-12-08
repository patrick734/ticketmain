"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError, type TransactionReceipt } from "viem";
import { useAccount, useConnect, useSwitchChain } from "wagmi";
import { ELYSIUM } from "@/config/site";

/** A clock that ticks every second, for countdowns. */
export function useNow() {
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const t = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** False on the server and in the first render, true after: for anything that depends on the browser's clock or time zone. */
export const useMounted = () =>
  useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );

/** Connected, and on Elysium: connects or switches (adding the network to the wallet if needed) first. */
export function useReadyWallet() {
  const { address, isConnected, chainId } = useAccount();
  const { connectAsync, connectors } = useConnect();
  const { switchChainAsync } = useSwitchChain();
  const onElysium = chainId === ELYSIUM.id;
  const ensure = async () => {
    if (!isConnected) {
      const c = connectors[0];
      if (!c) throw new Error("No browser wallet found. Install MetaMask, Rabby or OKX Wallet.");
      await connectAsync({ connector: c, chainId: ELYSIUM.id });
    }
    if (chainId !== ELYSIUM.id) await switchChainAsync({ chainId: ELYSIUM.id });
  };
  return { address, isConnected, onElysium, ensure };
}

const FRIENDLY: Record<string, string> = {
  BadEvent: "There's no event with that number.",
  BadTicket: "There's no such ticket, or it was returned.",
  BadTerms: "Check the event: a real coin, sales closing before it starts, a start within a year, an end within 30 days of the start, and a return cutoff before sales close.",
  BadText: "Check the text: a title of 1 to 80 characters, a place up to 120 and a description up to 600.",
  BadAmount: "Check the amount: the right price, 1 to 20 tickets at a time, a resale price no higher than face value, and a coin that doesn't take a cut on transfer.",
  NotAllowed: "Your wallet can't do that here. It may not hold that ticket, be over the per-wallet limit, or not be the organiser or a door wallet.",
  NotNow: "That can't be done at this point in the event. Refresh to see where it stands.",
  SoldOut: "There aren't that many tickets left.",
  NothingOwed: "There's nothing for that ticket to take back.",
  TransferFailed: "A payment couldn't be delivered. Nothing was changed.",
  InvalidConfig: "That setting isn't allowed.",
};

/** Turns wallet and contract errors into a sentence anyone can act on. */
export function explain(e: unknown): string {
  if (e instanceof BaseError) {
    if (e.walk((x) => x instanceof UserRejectedRequestError)) return "You cancelled it in your wallet.";
    const revert = e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null;
    const name = revert?.data?.errorName;
    if (name && FRIENDLY[name]) return FRIENDLY[name];
    if (/insufficient funds/i.test(e.message)) return "Not enough HYPE in your wallet for gas.";
    return e.shortMessage || e.message;
  }
  return e instanceof Error ? e.message : "Something went wrong.";
}

/**
 * Waits for a transaction and throws if it reverted. (Waiting alone resolves for a reverted transaction too, which
 * would let the site report success for something that didn't happen.)
 */
export async function confirmed(
  pc: {
    waitForTransactionReceipt: (a: { hash: `0x${string}` }) => Promise<TransactionReceipt>;
  },
  hash: `0x${string}`,
) {
  const r = await pc.waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("The transaction failed on-chain, so nothing changed. Refresh and check the details, then try again.");
  return r;
}

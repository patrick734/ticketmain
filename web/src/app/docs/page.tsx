import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

const N = ({ children }: { children: React.ReactNode }) => <span className="num">{children}</span>;

export default function Docs() {
  const t = SITE.brand.ticker;
  const E = SITE.event;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Tickets does",
      body: (
        <p>
          Tickets sells event tickets on Elysium (chain {ELYSIUM.id}). Buyers pay in HYPE or any coin the organiser picks, and the contract holds the money until the event is
          over. If the organiser cancels, every holder takes back the full price. If most holders say they weren&apos;t let in, they take back their price too. Otherwise the
          organiser is paid once a short report window has passed.
        </p>
      ),
    },
    {
      id: "sell",
      title: "Selling tickets",
      body: (
        <Bullets
          items={[
            <>
              <b>Title</b> (up to {E.maxTitle} characters), <b>place</b> (up to {E.maxPlace}) and <b>details</b> (up to {E.maxAbout}). All are public on-chain and can&apos;t be
              changed later.
            </>,
            <>
              <b>Start and length</b>: up to a year ahead, lasting up to {E.maxLengthDays} days.
            </>,
            <>
              <b>Price</b>: in HYPE, in any coin on Elysium, or free. Coins that take a cut on transfer are refused, so what buyers pay is exactly what&apos;s held.
            </>,
            <>
              <b>Tickets</b>: up to {E.maxCapacity.toLocaleString("en-US")}, with an optional limit per wallet. Sales close when it starts, or earlier if you choose.
            </>,
            <>
              <b>Returns</b>: off, or open until sales close. You can keep a return fee of up to {E.maxReturnFeePct}% of the price; the rest goes back to the holder and the
              ticket goes back on sale.
            </>,
            <>You can&apos;t buy tickets to your own event. You can cancel it any time before it&apos;s paid out; every holder can then take back the full price.</>,
          ]}
        />
      ),
    },
    {
      id: "hold",
      title: "Holding a ticket",
      body: (
        <Bullets
          items={[
            <>Each ticket has its own page and number. You can give it to another wallet, or list it for resale at any price up to face value. Resales pay you straight away.</>,
            <>
              Nothing stops two people agreeing a higher price elsewhere and then using <b>give</b>. The face-value cap only covers sales through the contract.
            </>,
            <>At the door, open your ticket and show the pass. Your wallet signs it (free, no transaction) and it stays valid for {Math.round(E.passSeconds / 60)} minutes.</>,
            <>Shared (contract) wallets can&apos;t sign passes. Give the ticket to a personal wallet before you go.</>,
          ]}
        />
      ),
    },
    {
      id: "door",
      title: "At the door",
      body: (
        <Bullets
          items={[
            <>
              Doors open {E.doorsOpenHours} hours before the start and close when the event ends. The organiser, or any door wallet they added, opens the event&apos;s door page
              (<N>/e/&lt;id&gt;/door</N>).
            </>,
            <>
              Scan the holder&apos;s pass or paste its code. The page checks that the pass is for this event, signed by the wallet holding the ticket, recent, and not already
              used. Checking in is a transaction, so each ticket gets in once.
            </>,
          ]}
        />
      ),
    },
    {
      id: "after",
      title: "After the event: reports, refunds and payout",
      body: (
        <Bullets
          items={[
            <>
              From the start until {E.reportDays} days after the end, holders whose tickets weren&apos;t checked in can report the event. Checking a ticket in clears its report.
            </>,
            <>
              {E.reportDays} days after the end, anyone can close the event. If reports reach half the tickets sold, each reporter (and any other unused ticket) can take back
              its price, and the organiser is paid only for checked-in tickets. Otherwise the organiser is paid everything held.
            </>,
            <>
              The contract enforces these rules. It can&apos;t tell a good event from a bad one; a door team that checks nobody in, or holders who report falsely, can change the
              outcome. Buy from organisers you can check.
            </>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          The fee is taken only from HYPE paid to the organiser: 0.5% at launch, never above 2%, and fixed for each event when it&apos;s made. Coin events, buying, giving,
          resale, returns and refunds are free. The fee goes to the fee vault, which sends it only to the treasury. The owner of the contracts can change the fee for events made
          later, and nothing else. ${t} is Tickets&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Tickets", SITE.addresses.tickets],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <N>create(EventInput)</N> returns the event&apos;s id (<N>token</N> <N>address(0)</N> is HYPE; times are unix seconds; <N>returnUntil</N> 0 means no returns).{" "}
          <N>buy(id, count)</N> (send HYPE with it), <N>give</N>, <N>list</N>, <N>unlist</N>, <N>buyListed</N>, <N>returnTicket</N>, <N>setDoor</N>, <N>checkIn</N>,{" "}
          <N>report(tickets)</N>, <N>cancel</N>, <N>close</N>, <N>refund(tickets)</N>, <N>withdraw(wallet, tokens)</N>. Reads: <N>getEvent(s)</N>, <N>getTicket(s)</N>,{" "}
          <N>eventTickets(id, start, count)</N>, <N>organisedBy</N>, <N>ticketsOf</N>, <N>boughtBy</N>, <N>isDoor</N>, <N>owed(Many)</N>, <N>eventCount</N>,{" "}
          <N>ticketCount</N>. Events: <N>Created</N>, <N>Bought</N>, <N>Given</N>, <N>Listed</N>, <N>Unlisted</N>, <N>Resold</N>, <N>Returned</N>, <N>DoorSet</N>,{" "}
          <N>CheckedIn</N>, <N>Reported</N>, <N>Cancelled</N>, <N>Closed</N>, <N>Refunded</N>, <N>Paid</N>, <N>Withdrawn</N>. A check-in pass is{" "}
          <N>tix1.&lt;ticket&gt;.&lt;unix time&gt;.&lt;signature&gt;</N>, a personal_sign of the text shown on the ticket page. Pages are <N>/e/&lt;id&gt;</N>,{" "}
          <N>/e/&lt;id&gt;/door</N> and <N>/t/&lt;ticket&gt;</N>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Event tickets whose money is held until the event happens: cancelled events refund everyone, and resale never goes above face value.</p>}
      sections={sections}
    />
  );
}

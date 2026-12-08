import type { Metadata } from "next";
import Link from "next/link";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";

export const metadata: Metadata = { title: `Terms · ${SITE.brand.name}` };

const UPDATED = "8 December 2026";

export default function Terms() {
  const n = SITE.brand.name;
  const who = `the team behind ${n} (“${n}”, “we”, “us”)`;
  const contact = SITE.links.x ? (
    <a href={SITE.links.x} target="_blank" rel="noreferrer" className="text-sea hover:underline">
      our X account
    </a>
  ) : (
    <>our official channels</>
  );

  const sections: DocSection[] = [
    {
      id: "agreement",
      title: "These terms",
      body: (
        <p>
          These terms are an agreement between you and {who}. They cover this website and its tools: selling, buying, giving, reselling, returning, checking in and refunding event tickets on the Tickets contract (the
          &ldquo;Site&rdquo;). By using the Site you accept them. How we handle data is in the{" "}
          <Link href="/privacy" className="text-sea hover:underline">
            Privacy Policy
          </Link>
          .
        </p>
      ),
    },
    {
      id: "eligibility",
      title: "Who can use it",
      body: (
        <p>
          You must be at least 18 and able to enter a binding agreement where you live. Don&apos;t use the Site if you&apos;re on a sanctions list, act for someone who is, or are
          in a place where using it would break the law.
        </p>
      ),
    },
    {
      id: "service",
      title: "What the Site is",
      body: (
        <>
          <p>
            The Site is an interface to the Tickets contract, public smart contracts on Elysium (chain {ELYSIUM.id}). It is non-custodial: we never hold your funds or keys, and every
            transaction is signed by you in your own wallet. Transactions on Elysium are final once confirmed.
          </p>
          <p>
            We don&apos;t check or endorse events, who organises them, what they say or the coins they&apos;re priced in. Anyone can put up an event and write anything in it. An organiser can fail to hold the event they described; buy only from organisers you can check.
          </p>
        </>
      ),
    },
    {
      id: "tickets",
      title: "Events and tickets",
      body: (
        <Bullets
          items={[
            <>Ticket money is held by the contract and moves only by its rules: back to holders if the event is cancelled, returned or fails on reports, and to the organiser otherwise. We can&apos;t change an event, check anyone in, reverse a payout or move anyone&apos;s money.</>,
            <>Once an event is closed and the organiser is paid, that money is theirs. Reports can only stop a payout before the event is closed.</>,
            <>Organisers are responsible for holding the event they described, for the venue, safety and any licences, and for checking people in honestly. Holders are responsible for reporting only when they weren&apos;t let in.</>,
            <>Resale through the contract is capped at face value. Private deals outside it are between the people making them; we can&apos;t stop or undo them.</>,
            <>You are responsible for any tax or legal obligations on what you sell or buy.</>,
            <>Smart contracts can have bugs. The contracts are public and verified, but use them at your own risk.</>,
          ]}
        />
      ),
    },
    {
      id: "conduct",
      title: "Fair use",
      body: (
        <Bullets
          items={[
            <>Don&apos;t attack, overload or try to disrupt the Site or its contracts.</>,
            <>Don&apos;t use the Site to mislead others or break the law.</>,
            <>If you find a security issue, tell us through {contact} rather than exploiting it.</>,
          ]}
        />
      ),
    },
    {
      id: "changes",
      title: "Changes",
      body: (
        <p>
          We may update these terms; the date at the top shows the latest version, and we&apos;ll announce significant changes on our channels. Continuing to use the Site means you
          accept the updated terms. If any part can&apos;t be enforced, the rest still applies.
        </p>
      ),
    },
    {
      id: "contact",
      title: "Contact",
      body: <p>Questions about these terms: {contact}.</p>,
    },
  ];

  return (
    <DocLayout
      label="Legal"
      title="Terms of use"
      sub={`LAST UPDATED ${UPDATED.toUpperCase()}`}
      summary={
        <Bullets
          items={[
            <>The Site is a non-custodial interface: you keep your own wallet, and we never hold your funds.</>,
            <>Nothing on the Site is financial advice. Do your own research.</>,
            <>The only fee is a small share of HYPE paid out to organisers, and it isn&apos;t refundable.</>,
          ]}
        />
      }
      sections={sections}
    />
  );
}

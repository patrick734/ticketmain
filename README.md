# Tickets ($TIX)

Event tickets on **Elysium mainnet** (chain 99901) whose money is held until the event happens. An organiser sells
tickets in HYPE, any coin, or for free. The contract holds what buyers pay until the event is over. If the organiser
cancels, every holder takes back the full price. Tickets can be given away or resold, never above face value. At the
door, holders show a pass their wallet signs, and each ticket gets in once.

| Folder | What's in it |
|---|---|
| `contracts/` | Foundry: `Tickets`, `TicketsFeeVault`, tests (incl. a fuzz test and a fork test), deploy and verify scripts |
| `web/` | Next.js site: sell tickets (HYPE, a coin or free; start, length, sales close, per-wallet limit, returns), each event's page (buy with approval, your tickets, resale, report, refunds, door wallets, cancel, pay out, withdraw), each ticket's page (signed QR pass, give, resell, return, report, refund), a door page (camera scan or pasted code, check in), latest events, yours, find, wallet pages, docs, terms, privacy |
| `brand/` | Token image, X profile picture and banner, and the script that renders them |

## How it works

- **Selling.** `create(EventInput)`: a price in HYPE or a coin (coins that take a cut on transfer are refused) or 0 for
  free, 1–100,000 tickets, an optional per-wallet limit, a start up to a year ahead lasting up to 30 days, when sales
  close (no later than the start), and returns (off, or open until sales close with a return fee of up to 50%). Title
  up to 80 bytes, place up to 120, details up to 600.
- **Buying.** `buy(id, count)` (1–20 at a time) while sales are open. The organiser can't buy their own tickets.
- **Holding.** `give(ticket, to)`; `list(ticket, price)` at most face value, `unlist`, and `buyListed(ticket)`, which
  pays the seller straight away with no fee. `returnTicket(ticket)` before the cutoff refunds the price less the
  return fee, and the ticket goes back on sale.
- **The door.** From 12 hours before the start until the end, the organiser or a wallet they added with `setDoor` calls
  `checkIn(ticket)`. The site checks a pass first: `tix1.<ticket>.<time>.<signature>`, a personal_sign by the wallet
  holding the ticket, valid for 5 minutes.
- **Reports.** From the start until 2 days after the end, holders of tickets that weren't checked in can `report`.
- **Paying out.** 2 days after the end, anyone can `close(id)`. If reports reach half the tickets sold, the organiser is
  paid only for checked-in tickets and every other ticket can be refunded; otherwise the organiser gets everything held.
- **Cancelling.** `cancel(id)` by the organiser any time before close: every ticket can be refunded at full price
  (the organiser keeps return fees already paid).
- **Wallets that refuse payments.** HYPE is pushed with a gas limit; if a wallet refuses it or burns the gas, the amount
  is kept for that wallet (`owed`) and it calls `withdraw(wallet, tokens)` later. No wallet can block a payout or refund.
- **Fees.** `feeBps` (0.5% at launch, capped at 2%) is fixed per event when it's made and taken only from HYPE paid to
  the organiser. Buying, giving, resale, returns, refunds and coin events are free. It goes to `TicketsFeeVault`, which
  sends only to the treasury.
- **Owner:** can change only the fee for events made later. It can't change an event or move anyone's money.

The contract enforces the money rules, not the event itself, and it can't stop a private sale above face value that
ends in a `give`. The site and docs say both.

## Tests

```bash
cd contracts && npm install && forge test        # 13 tests incl. a fuzz test: everything paid out and refunded adds up to what was paid in
ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract TicketsFork -vv
cd ../web && npm install && npm run typecheck && npm run build
```

On the fork, a live Jointly 2-of-3 shared wallet made an event and added a door wallet through its own proposals; 5
tickets sold at 2 HYPE, 4 were checked in, and on close the wallet got 9.95 HYPE with 0.05 to the vault. A $ROOM event
was cancelled and both holders took their coins back.

The site was also tested end to end on a fork with browser wallets:
- the form asked for a name, refused one over 80 characters, and refused a start that would close sales in the past;
- a 2 HYPE event with 5 tickets, 2 per wallet and a 10% return fee: the organiser wasn't offered tickets; a third
  ticket for the same wallet was refused; it sold out; a holder returned one for 1.8 HYPE and it went back on sale;
- a ticket was given to another wallet; a resale at 3 HYPE was refused, at 1.5 it sold and the seller got exactly 1.5;
- a $ROOM event: approval, 3 tickets, cancelled by the organiser, all 3,000 ROOM taken back;
- at the door: a signed pass was checked in by a door wallet, the same pass then showed as used, a pass edited to another
  ticket was refused, and the organiser checked in the given and the resold tickets (3 of 4);
- one report of 4 didn't stop payment: 8.159 HYPE to the organiser (4 tickets plus the return fee, less the fee), 0.041
  to the vault, nothing left in the contract;
- an event reported by 3 of 4 tickets: the organiser was paid only for the checked-in one (0.995), the reporter took
  back 3 HYPE, and nothing was left in the contract;
- a free event; the lists, Find with a pasted ticket link, and wallet pages;
- no page errors, and no horizontal overflow on a phone.

## Launch runbook

1. **Deploy** from a fresh wallet: `forge script script/Deploy.s.sol --rpc-url https://rpc.elysium.kinetiq.xyz --broadcast --account <keystore>`.
   Optional env: `OWNER`, `TREASURY`, `FEE_BPS`.
2. **Verify**: `OWNER=0x… ./script/verify.sh <vault> <tickets>`.
3. **Fill in `web/src/config/site.ts`** (`tickets`, `feeVault`, `deployBlock`) and put the site on Vercel (root `web`).
4. **Before launching $TIX**: `python3 tools/launch-check.py bots` from the Flip repo; afterwards its `report` command.
5. **After $TIX launches**: set `addresses.token`.

/**
 * Every setting for the Tickets site lives here. Until the Tickets contract's address is set, the site shows its
 * pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Tickets",
    ticker: "TIX",
    tagline: "Event tickets on Elysium whose money is held until the event happens. Cancelled? Everyone gets it back. Resold? Never above face value.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    tickets: "0xacc9bdf36C5b497F0A8d75402C765B18E109D0C5" as `0x${string}` | "",
    feeVault: "0xFD94b112546F3786767A1abe0ba52731Cc3ba877" as `0x${string}` | "",
    /** The $TIX token, once launched on Montra. */
    token: "0x0f8792f06ebf4976d0c0207eab33e59c616fc4fb" as `0x${string}` | "",
  },
  /** Block Tickets was deployed at. */
  deployBlock: 20216776,

  /** ElyNames on Elysium, for typing wallets as name.ely and showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  event: {
    /** Must match the contract's limits. */
    maxTitle: 80,
    maxPlace: 120,
    maxAbout: 600,
    maxCapacity: 100_000,
    maxPerBuy: 20,
    maxReturnFeePct: 50,
    maxLengthDays: 30,
    doorsOpenHours: 12,
    reportDays: 2,
    /** Event lengths offered on the form, in hours. */
    lengths: [2, 4, 8, 24, 72],
    defaultLength: 4,
    /** Ticket counts offered on the form (any number up to maxCapacity can be typed). */
    capacities: [20, 50, 100, 500],
    /** Per-wallet limits offered on the form; 0 = no limit. */
    perWallet: [1, 2, 4, 0],
    /** When sales close, in hours before the start (0 = when it starts). */
    salesCloseHours: [0, 1, 24],
    /** Return fees offered, in percent kept by the organiser (returns are open until sales close). */
    returnFees: [0, 10, 25],
    /** Events shown on the home page, newest first. */
    latest: 12,
    /** Events and tickets listed per group on a wallet's page. */
    listed: 50,
    /** Tickets read per event (for counts on its page and for the door). */
    ticketsShown: 500,
    /** How long a check-in pass stays valid, in seconds. The door checks it against its own clock. */
    passSeconds: 300,
  },

  links: {
    /** The site's own address: share cards and links on X use it. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://tickets.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once the Tickets contract's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.tickets);

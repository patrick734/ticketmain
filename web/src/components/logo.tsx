import { SITE } from "@/config/site";

/** The Tickets mark: a ticket (fuchsia) with its stub (emerald), notched at the tear line, with a star cut in. Drawn on a 64 grid. */
export const PINK = "#E879F9";
export const GREEN = "#34D399";
export const CUT = "#050607";
export const MARK: [string, string][] = [
  ["M8 14h34v36H8a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4z", PINK],
  ["M44 14h12a4 4 0 0 1 4 4v28a4 4 0 0 1-4 4H44z", GREEN],
  ["M38 14a5 5 0 0 0 10 0z", CUT],
  ["M38 50a5 5 0 0 1 10 0z", CUT],
  ["M23 21.5l2.8 7.7 7.7 2.8-7.7 2.8-2.8 7.7-2.8-7.7-7.7-2.8 7.7-2.8z", CUT],
  ["M50.5 24h3v3h-3zM50.5 30.5h3v3h-3zM50.5 37h3v3h-3z", CUT],
];

export function LogoMark({ size = 32, glow = false }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" style={glow ? { filter: "drop-shadow(0 0 10px rgba(232,121,249,0.4))" } : undefined}>
      {MARK.map(([d, fill], i) => (
        <path key={i} d={d} fill={fill} />
      ))}
    </svg>
  );
}

/** The brand name as a logo, in fuchsia. */
export function Wordmark({ className = "" }: { className?: string }) {
  return <span className={`font-semibold tracking-tight text-gold ${className}`}>{SITE.brand.name}</span>;
}

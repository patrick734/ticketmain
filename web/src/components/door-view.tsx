"use client";

import jsQR from "jsqr";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { recoverMessageAddress, type Address } from "viem";
import { useAccount } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { tickets, useNames, ZERO } from "@/lib/coins";
import { short } from "@/lib/format";
import { useMounted, useNow } from "@/lib/hooks";
import { STATE, doorsOpen, parsePass, passMessage, same, useEvent, useIsDoor, useTicket, whenText } from "@/lib/tickets";
import { Box } from "./event-view";
import { Note, useSend } from "./send";

/** The camera, reading QR codes until one is found. */
function Scanner({ onCode, onClose }: { onCode: (c: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stream: MediaStream | undefined;
    let frame = 0;
    let stopped = false;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    const tick = () => {
      if (stopped) return;
      const v = video.current;
      if (v && ctx && v.readyState >= 2 && v.videoWidth) {
        canvas.width = v.videoWidth;
        canvas.height = v.videoHeight;
        ctx.drawImage(v, 0, 0);
        const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const found = jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" });
        if (found?.data) {
          onCode(found.data);
          return;
        }
      }
      frame = requestAnimationFrame(tick);
    };
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: "environment" }, audio: false })
      .then((s) => {
        stream = s;
        if (stopped) return s.getTracks().forEach((x) => x.stop());
        if (video.current) {
          video.current.srcObject = s;
          void video.current.play();
        }
        frame = requestAnimationFrame(tick);
      })
      .catch(() => setErr("The camera couldn't start. Allow camera access, or paste the pass code below."));
    if (!navigator.mediaDevices) setErr("This browser has no camera access here. Paste the pass code below.");
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach((x) => x.stop());
    };
  }, [onCode]);
  return (
    <div className="space-y-2">
      <video ref={video} muted playsInline className="aspect-square w-full bg-black object-cover" />
      {err && <p className="text-[12px] text-amber">{err}</p>}
      <button type="button" onClick={onClose} className="btn h-9 w-full">
        Stop the camera
      </button>
    </div>
  );
}

type Check = { ok: true; ticket: bigint; owner: Address } | { ok: false; why: string } | null;

/** The door: read a holder's pass, check it against the chain, and check the ticket in. */
export function DoorView({ id }: { id: bigint }) {
  const { address } = useAccount();
  const now = useNow();
  const mounted = useMounted();
  const { e, loading } = useEvent(id);
  const isDoor = useIsDoor(id, address);
  const [code, setCode] = useState("");
  const [scan, setScan] = useState(false);
  const pass = parsePass(code);
  const { t: k } = useTicket(pass?.ticket ?? 0n);
  const [signer, setSigner] = useState<{ code: string; who?: Address }>({ code: "" });
  const names = useNames(k && k.owner !== ZERO ? [k.owner] : []);
  const send = useSend();

  // Who signed the pass (worked out in the browser; nothing is sent anywhere).
  useEffect(() => {
    if (!pass) return;
    let gone = false;
    recoverMessageAddress({ message: passMessage(pass.ticket, pass.at), signature: pass.sig })
      .then((who) => !gone && setSigner({ code, who }))
      .catch(() => !gone && setSigner({ code }));
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  if (!IS_LIVE) return <p className="panel p-5 text-[14px] text-soft">The door opens once the contract is live.</p>;
  if (loading) return <p className="panel p-5 text-[14px] text-muted">Loading event #{id.toString()}…</p>;
  if (!e) return <p className="panel p-5 text-[14px] text-soft">There&apos;s no event #{id.toString()}.</p>;

  const t = mounted ? now : 0;
  const role = same(address, e.organiser) || isDoor;
  const loaded = !!pass && !!k && k.id === pass.ticket && signer.code === code;
  const check: Check = !code
    ? null
    : !pass
      ? { ok: false, why: "That isn't a Tickets pass." }
      : !loaded
        ? null
        : k!.eventId !== e.id
          ? { ok: false, why: `Ticket #${pass.ticket} is for another event (#${k!.eventId}).` }
          : k!.owner === ZERO
            ? { ok: false, why: "That ticket was returned." }
            : k!.used
              ? { ok: false, why: "That ticket has already been checked in." }
              : k!.refunded
                ? { ok: false, why: "That ticket was refunded." }
                : !signer.who || !same(signer.who, k!.owner)
                  ? { ok: false, why: "The pass wasn't signed by the wallet holding this ticket. Ask them to make a new pass from their own ticket page." }
                  : Math.abs(t - pass.at) > SITE.event.passSeconds
                    ? { ok: false, why: "This pass is too old. Ask them to make a new one (it's free)." }
                    : { ok: true, ticket: pass.ticket, owner: k!.owner };
  const closedText =
    e.state !== STATE.Open ? "This event is closed." : !doorsOpen(e, t) ? (t && t >= e.endsAt ? "The event has ended." : `Doors open ${SITE.event.doorsOpenHours} hours before ${mounted ? whenText(e.startsAt) : "the start"}.`) : null;

  const done = (n: bigint) => `Ticket #${n} checked in. Next!`;
  const checkIn = (n: bigint) => void send.run((w) => w({ ...tickets, functionName: "checkIn", args: [n] }), done(n)).then((r) => r && setCode(""));

  return (
    <div className="mx-auto max-w-[560px] space-y-4">
      <div className="panel p-4 sm:p-5">
        <span className="label">Door · event #{e.id.toString()}</span>
        <h1 className="mt-1 break-words text-[22px] font-semibold tracking-tight">
          <Link href={`/e/${e.id}`} className="hover:text-gold">
            {e.title}
          </Link>
        </h1>
        <p className="num mt-2 text-[13px] text-soft">
          <span className="text-gold">{e.checkedIn}</span> of {e.sold} checked in
        </p>
        {closedText && <p className="mt-1 text-[12.5px] text-amber">{closedText}</p>}
        {!role && <p className="mt-1 text-[12.5px] text-amber">Your wallet isn&apos;t on this event&apos;s door. You can check passes, but only the organiser or a door wallet can check tickets in.</p>}
      </div>

      <Box title="Read a pass">
        {scan ? (
          <Scanner
            onCode={(c) => {
              setScan(false);
              setCode(c.trim());
            }}
            onClose={() => setScan(false)}
          />
        ) : (
          <button type="button" onClick={() => setScan(true)} className="btn btn-gold h-11 w-full">
            Scan with the camera
          </button>
        )}
        <input
          value={code}
          onChange={(ev) => setCode(ev.target.value.trim())}
          placeholder="…or paste a pass code (tix1.…)"
          aria-label="pass code"
          spellCheck={false}
          className="num h-10 w-full border border-line bg-panel-2 px-3 text-[12.5px] outline-none focus:border-gold/60"
        />
      </Box>

      {code && !check && (
        <div className="panel p-4 sm:p-5">
          <p className="text-[13px] text-muted">Checking the pass…</p>
        </div>
      )}
      {check && !check.ok && (
        <div className="panel space-y-1 border-amber/60 p-4 sm:p-5">
          <span className="label block !text-amber">Not valid</span>
          <p className="text-[14px] text-soft">{check.why}</p>
        </div>
      )}
      {check && check.ok && (
        <div className="panel space-y-3 border-gold/60 p-4 sm:p-5">
          <span className="label block !text-gold">Valid pass</span>
          <p className="num text-[20px] font-semibold text-gold">Ticket #{check.ticket.toString()}</p>
          <p className="num text-[12.5px] text-soft">held by {names(check.owner) ?? short(check.owner)}</p>
          <button type="button" onClick={() => checkIn(check.ticket)} disabled={!role || !!closedText || !!send.busy} className="btn btn-gold h-12 w-full">
            {send.busy ?? "Check in"}
          </button>
        </div>
      )}
      <Note msg={send.msg} />
      <p className="text-[11.5px] leading-relaxed text-muted">
        A pass is a message signed by the wallet holding the ticket, valid for {SITE.event.passSeconds / 60} minutes. This page checks the signature and the ticket on-chain; each
        ticket can only be checked in once.
      </p>
    </div>
  );
}

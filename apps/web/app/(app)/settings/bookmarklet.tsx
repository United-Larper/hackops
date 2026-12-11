"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Icon } from "@/components/icon";
import { StatusMessage } from "@/components/status-message";
import { newFillToken } from "@/lib/actions";

/**
 * The one-line loader that injects /fill.js from this app. Google Forms enforces Trusted Types, so the script URL
 * goes through a policy that allows this one URL and nothing else.
 */
const loader = (src: string) =>
  `javascript:((u,d,t)=>{let s=d.createElement('script'),p;try{p=t&&t.createPolicy('hackops'+Date.now(),{createScriptURL:x=>x===u?x:''})}catch(e){}s.src=p?p.createScriptURL(u):u;d.documentElement.appendChild(s)})(${JSON.stringify(src).replace(/"/g, "'")},document,window.trustedTypes)`;

export function Bookmarklet({ origin, token }: { origin: string; token: string | null }) {
  const link = useRef<HTMLAnchorElement>(null);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const code = token ? loader(`${origin}/fill.js?t=${token}`) : null;

  // React blocks javascript: URLs in href, so the bookmark's address is set on the element directly.
  useEffect(() => {
    if (code) link.current?.setAttribute("href", code);
  }, [code]);

  function make() {
    setConfirming(false);
    start(async () => {
      const r = await newFillToken();
      setStatus(r.error ? { text: r.error, error: true } : { text: token ? "New bookmarklet ready. Replace the old bookmark with it." : "Bookmarklet ready." });
    });
  }

  async function copy() {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setStatus({ text: "Copied. Add a bookmark named HackOps fill and paste this as its URL." });
    } catch {
      setStatus({ text: "Copy didn't work in this browser. Drag the button instead.", error: true });
    }
  }

  const statusLine = <StatusMessage text={status?.text} error={status?.error} collapseWhenEmpty />;

  if (!code) {
    return (
      <div className="flex flex-col gap-3">
        <p className="max-w-[62ch] text-[14px] leading-relaxed text-text-secondary">
          Your bookmarklet carries a secret of your own, so it only ever fills your details and the team&apos;s. Make it once; make a new one if the bookmark ever leaks.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={make} disabled={pending} className="btn btn-primary">
            {pending ? "Making…" : "Make the bookmarklet"}
          </button>
          {statusLine}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <ol className="flex flex-col gap-1.5 text-[13px] text-text-secondary">
          <li>1. Show your bookmarks bar (Ctrl/Cmd + Shift + B)</li>
          <li>2. Drag the volt button onto the bar (or copy its URL)</li>
          <li>3. Click it on any registration form and verify fields before submitting</li>
        </ol>
        <div className="flex flex-col items-center gap-1.5 rounded-[14px] border border-dashed border-border-strong bg-bg-sunken/50 px-5 py-4">
          <a
            ref={link}
            onClick={(e) => {
              e.preventDefault();
              setStatus({ text: "Drag this chip to your bookmarks bar, or use Copy bookmarklet." });
            }}
            draggable
            className="btn btn-live btn-sm cursor-grab active:cursor-grabbing"
          >
            <Icon name="bookmark" size={14} />
            HackOps fill
          </a>
          <span className="text-[11px] text-text-muted">Drag to bookmarks bar</span>
        </div>
      </div>

      <div className="flex items-center gap-3 rounded-[10px] bg-bg-inverse px-4 py-3 text-text-inverse">
        <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-text-inverse-muted">{code}</code>
        <button type="button" onClick={copy} className="btn btn-live btn-sm shrink-0">
          <Icon name="copy" size={13} />
          Copy
        </button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border-default pt-3">
        <div className="flex flex-wrap items-center gap-2">
          {confirming && (
            <button type="button" onClick={() => setConfirming(false)} className="btn btn-ghost btn-sm">
              Keep
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => (confirming ? make() : setConfirming(true))}
            className="btn btn-subtle btn-sm"
          >
            <Icon name="arrow-clockwise" size={13} />
            {pending ? "Making…" : confirming ? "Make a new secret" : "Regenerate token"}
          </button>
          {confirming && <span className="text-[12px] text-urgency-warning">The bookmark you have now stops working.</span>}
        </div>
        {!confirming && statusLine}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";

declare global {
  interface Window {
    PMNeon?: { on: () => boolean; set: (on: boolean) => void };
  }
}

/**
 * The switch for the neon cursor. The cursor itself, and remembering the
 * choice, live in /public/shared/neon-pref.js so the static 3D rooms honour
 * it too; this only reads and flips it.
 */
export default function NeonToggle({ className = "" }: { className?: string }) {
  const [on, setOn] = useState<boolean | null>(null);

  useEffect(() => {
    // neon-pref.js is deferred, so it may arrive after this mounts.
    const sync = () => setOn(window.PMNeon ? window.PMNeon.on() : false);
    sync();
    const onChange = (e: Event) => setOn(!!(e as CustomEvent).detail?.on);
    window.addEventListener("pm-neon-change", onChange);
    window.addEventListener("load", sync);
    return () => {
      window.removeEventListener("pm-neon-change", onChange);
      window.removeEventListener("load", sync);
    };
  }, []);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={!!on}
      onClick={() => window.PMNeon?.set(!on)}
      className={`inline-flex items-center gap-2.5 rounded-full border border-white/20 bg-black/30 px-4 py-2 text-xs font-semibold uppercase tracking-[0.16em] text-moonlit-100 backdrop-blur-sm transition hover:border-fuchsia-300/70 hover:text-white ${className}`}
    >
      <span
        aria-hidden="true"
        className={`relative h-4 w-7 rounded-full transition ${on ? "bg-fuchsia-400 shadow-[0_0_12px_rgba(232,121,249,.8)]" : "bg-white/20"}`}
      >
        <span
          className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${on ? "left-3.5" : "left-0.5"}`}
        />
      </span>
      Neon cursor
    </button>
  );
}

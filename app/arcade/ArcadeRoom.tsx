"use client";

import { useEffect, useRef, useState } from "react";

type Entry = { i: string; s: number };
type HofRow = Entry & { game: string };

const GAMES = [
  { slug: "spectral-manor-revenger",          title: "Revenger",         tag: "Defend the concert",   accent: "#c084fc", bg: "#0a0612" },
  { slug: "spectral-manor-mess-hall",         title: "Mess Hall",        tag: "Guard the buffet",     accent: "#f0abfc", bg: "#12091f" },
  { slug: "spectral-manor-swarm",             title: "Swarm",            tag: "Save the fans",        accent: "#22d3ee", bg: "#0b0614" },
  { slug: "spectral-skyline",                 title: "Luno's Flight",    tag: "Battle the witches",   accent: "#fbbf24", bg: "#0a0618" },
  { slug: "spectral-manor-soul-circuit",      title: "Soul Circuit",     tag: "Haunted hedge maze",   accent: "#e879f9", bg: "#0a0614" },
  { slug: "spectral-manor-crystal-dimension", title: "Crystal Dimension",tag: "Zero-G survival",      accent: "#67e8f9", bg: "#06040f" },
  { slug: "spectral-manor-infestation",       title: "Infestation",      tag: "Blast the Hauntipede", accent: "#4ade80", bg: "#0d0618" },
  { slug: "spectral-manor-cruise",            title: "Cruise",           tag: "Monster grand prix",   accent: "#ef4444", bg: "#07040f" },
  { slug: "spectral-manor-beam-me-up",        title: "Beam Me Up: Live!",tag: "Stop the abductions",  accent: "#67e8f9", bg: "#06040f" },
  { slug: "spectral-manor-amp-rampage",       title: "Amp Rampage",      tag: "Climb the rig",        accent: "#d9ff63", bg: "#0a0612" },
  { slug: "spectral-manor-hooded",            title: "House of the Hooded", tag: "Light every tile",  accent: "#c084fc", bg: "#0b0614" },
  { slug: "spectral-manor-graveyard-shift",   title: "Graveyard Shift",  tag: "Haul the gear",        accent: "#fb7185", bg: "#0d0618" },
];

const SHOW = 3;  // rows on each cabinet; the rest of its top 10 opens underneath
const TOP = 10;

type PMApi = { get(path: string): Promise<{ ok: boolean; games?: Record<string, Entry[]> }> };

// Used until the global boards arrive, and instead of them if the API can't be
// reached: the last global board this browser saw (written here and by
// public/arcade/games/leaderboard.js). Global only, on purpose — a player's own
// browser scores are never shown, so every visitor sees the same boards.
function readCached(slug: string): Entry[] {
  try {
    const rows = JSON.parse(localStorage.getItem("spectralArcade.global." + slug) || "null");
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export default function ArcadeRoom() {
  const [boards, setBoards] = useState<Record<string, Entry[]>>({});
  const [hof, setHof] = useState<HofRow[]>([]);
  const [open, setOpen] = useState<string | null>(null); // cabinet showing its full top 10
  const [live, setLive] = useState(false); // desktop → live iframes
  const [vrCapable, setVrCapable] = useState(false);
  const lastFetch = useRef(0);

  function show(next: Record<string, Entry[]>) {
    // One champion per game. Ranking every score by raw points let the game
    // with the biggest numbers take the whole list.
    const all: HofRow[] = [];
    GAMES.forEach((g) => {
      const best = (next[g.slug] || [])[0];
      if (best) all.push({ ...best, game: g.title });
    });
    all.sort((x, y) => x.game.localeCompare(y.game));
    setBoards(next);
    setHof(all);
  }

  function refresh() {
    // focus and visibilitychange both fire on returning from a game
    if (Date.now() - lastFetch.current < 10000) return;
    lastFetch.current = Date.now();

    const cached: Record<string, Entry[]> = {};
    GAMES.forEach((g) => (cached[g.slug] = readCached(g.slug)));
    show(cached);

    const api = (window as Window & { PMApi?: PMApi }).PMApi;
    api?.get("/scores")
      .then((res) => {
        if (!res.ok || !res.games) return;
        const global: Record<string, Entry[]> = {};
        GAMES.forEach((g) => {
          global[g.slug] = (res.games![g.slug] || []).map((e) => ({ i: e.i, s: e.s }));
          try {
            localStorage.setItem("spectralArcade.global." + g.slug, JSON.stringify(global[g.slug]));
          } catch {}
        });
        show(global);
      })
      .catch(() => {});
  }

  useEffect(() => {
    refresh();
    // live gameplay previews only on roomy, fine-pointer (desktop) screens
    const mq = window.matchMedia("(min-width: 900px) and (pointer: fine)");
    const apply = () => setLive(mq.matches);
    apply();
    mq.addEventListener?.("change", apply);
    const xr = (navigator as Navigator & { xr?: { isSessionSupported(mode: string): Promise<boolean> } }).xr;
    xr?.isSessionSupported("immersive-vr").then(setVrCapable).catch(() => {});
    // re-read boards when returning from a game
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      mq.removeEventListener?.("change", apply);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, []);

  return (
    <div className="sm-room">
      <style>{CSS}</style>

      {vrCapable && (
        <div className="sm-vr-banner">
          <span><strong>Quest detected</strong> Choose a cabinet, then select <em>Enter VR Theater</em>.</span>
          <span>Seated mode · Touch controllers · Adjustable screen</span>
        </div>
      )}

      <div className="sm-cabinets">
        {GAMES.map((g) => {
          const rows = boards[g.slug] || [];
          return (
            <div className="sm-cab" key={g.slug} style={{ ["--accent" as string]: g.accent }}>
              {/* marquee */}
              <div className="sm-marquee">{g.title}</div>
              <div className="sm-vr-ready">VR READY</div>

              {/* screen */}
              <div className="sm-screen-wrap">
                <div className="sm-screen" style={{ background: g.bg }}>
                  {live ? (
                    <iframe
                      className="sm-frame"
                      src={`/arcade/games/${g.slug}/index.html?attract=1`}
                      title={g.title}
                      loading="lazy"
                      scrolling="no"
                      tabIndex={-1}
                    />
                  ) : (
                    <div className="sm-static">
                      <div className="sm-static-title">{g.title}</div>
                      <div className="sm-static-tag">{g.tag}</div>
                      <div className="sm-static-cta">▶ TAP TO PLAY</div>
                    </div>
                  )}
                  <div className="sm-scan" />
                </div>
                {/* full-cabinet click target → play the real game */}
                <a className="sm-play" href={`/arcade/games/${g.slug}/index.html`} aria-label={`Play ${g.title}`} />
              </div>

              {/* control panel */}
              <div className="sm-panel">
                <div className="sm-stick" />
                <div className="sm-btns">
                  <span /><span /><span />
                </div>
              </div>

              {/* per-cabinet top 3, and the rest of the global top 10 on request */}
              <div className="sm-cabboard">
                {Array.from({ length: open === g.slug ? TOP : SHOW }, (_, i) => (
                  <div className="sm-row" key={i}>
                    <span className="sm-rank">{i + 1}</span>
                    <span className="sm-who">{rows[i] ? rows[i].i : "---"}</span>
                    <span className="sm-score">{rows[i] ? rows[i].s.toLocaleString() : "—"}</span>
                  </div>
                ))}
                <button
                  type="button"
                  className="sm-more"
                  aria-expanded={open === g.slug}
                  onClick={() => setOpen(open === g.slug ? null : g.slug)}
                >
                  {open === g.slug ? "Show top 3" : "Show top 10"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* combined Hall of Fame */}
      <section className="sm-hof">
        <h2>Hall of Fame</h2>
        <p className="sm-hof-sub">The reigning champion of every cabinet. Every run is recorded; each board shows a player once, at their best.</p>
        {hof.length === 0 ? (
          <div className="sm-hof-empty">No scores yet — set the first record!</div>
        ) : (
          <ol className="sm-hof-list">
            {hof.map((e, i) => (
              <li key={i}>
                <span className="sm-hof-rank">♛</span>
                <span className="sm-hof-who">{e.i}</span>
                <span className="sm-hof-score">{e.s.toLocaleString()}</span>
                <span className="sm-hof-game">{e.game}</span>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

const CSS = `
.sm-room { max-width: 1100px; margin: 0 auto; padding: 0 1rem 4rem; }
.sm-vr-banner { display:flex; align-items:center; justify-content:space-between; gap:1rem; margin:0 0 1.4rem;
  padding:.85rem 1rem; border:1px solid rgba(217,255,99,.35); border-radius:12px;
  background:linear-gradient(90deg,rgba(217,255,99,.09),rgba(124,58,237,.1)); color:#ddd6fe; font-size:.8rem; }
.sm-vr-banner strong { color:#d9ff63; margin-right:.45rem; }
.sm-vr-banner span:last-child { color:#9f94bb; font-size:.7rem; white-space:nowrap; }
@media(max-width:620px){.sm-vr-banner{align-items:flex-start;flex-direction:column}.sm-vr-banner span:last-child{white-space:normal}}

.sm-cabinets {
  display: grid; grid-template-columns: repeat(4, 1fr); gap: 1.6rem;
}
@media (max-width: 900px) { .sm-cabinets { grid-template-columns: repeat(2, 1fr); gap: 1rem; } }
@media (max-width: 520px) { .sm-cabinets { grid-template-columns: 1fr 1fr; gap: .7rem; } }

.sm-cab {
  position: relative; display: flex; flex-direction: column; align-items: stretch;
  background: linear-gradient(180deg, #241436 0%, #160c26 60%, #0f0a18 100%);
  border: 2px solid #3b2660; border-radius: 16px 16px 10px 10px;
  padding: .5rem .5rem .7rem; box-shadow: 0 10px 30px rgba(0,0,0,.5), inset 0 0 30px rgba(124,58,237,.08);
  transition: transform .2s, box-shadow .2s, border-color .2s;
}
.sm-cab:hover { transform: translateY(-4px); border-color: var(--accent);
  box-shadow: 0 16px 40px rgba(0,0,0,.6), 0 0 30px color-mix(in srgb, var(--accent) 40%, transparent); }

.sm-marquee {
  text-align: center; font-family: var(--font-cinzel), 'Cinzel', Georgia, serif; font-weight: 700;
  font-size: .82rem; letter-spacing: 1px; color: #0f0a18;
  background: linear-gradient(180deg, var(--accent), color-mix(in srgb, var(--accent) 60%, #fff));
  border-radius: 8px; padding: .32rem .3rem; margin-bottom: .5rem;
  text-shadow: 0 1px 0 rgba(255,255,255,.3);
  box-shadow: 0 0 16px color-mix(in srgb, var(--accent) 55%, transparent);
}
.sm-vr-ready { position:absolute; right:.72rem; top:2.72rem; z-index:4; border:1px solid rgba(217,255,99,.45);
  border-radius:999px; padding:.14rem .38rem; background:rgba(5,7,10,.82); color:#d9ff63;
  font:700 .5rem ui-monospace,monospace; letter-spacing:.08em; pointer-events:none; }

.sm-screen-wrap { position: relative; }
.sm-screen {
  position: relative; aspect-ratio: 16 / 10; border-radius: 6px; overflow: hidden;
  border: 4px solid #05030b; box-shadow: inset 0 0 22px rgba(0,0,0,.9);
}
.sm-frame { width: 100%; height: 100%; border: 0; display: block; pointer-events: none; }
.sm-scan { position: absolute; inset: 0; pointer-events: none;
  background: repeating-linear-gradient(0deg, rgba(0,0,0,.16) 0, rgba(0,0,0,.16) 1px, transparent 1px, transparent 3px);
  border-radius: 6px; }
.sm-play { position: absolute; inset: 0; z-index: 3; cursor: pointer; }

.sm-static { position: absolute; inset: 0; display: flex; flex-direction: column;
  align-items: center; justify-content: center; text-align: center; gap: .25rem; }
.sm-static-title { font-family: var(--font-cinzel), 'Cinzel', Georgia, serif; font-weight: 700; font-size: 1rem;
  color: var(--accent); text-shadow: 0 0 14px var(--accent); }
.sm-static-tag { font-size: .68rem; color: #a78bfa; }
.sm-static-cta { margin-top: .4rem; font-size: .62rem; letter-spacing: 2px; color: #e0d4ff;
  border: 1px solid #7c3aed; border-radius: 4px; padding: .18rem .5rem; }

.sm-panel { display: flex; align-items: center; justify-content: center; gap: .6rem;
  padding: .5rem 0 .35rem; }
.sm-stick { width: 14px; height: 14px; border-radius: 50%; background: #ef4444;
  box-shadow: 0 6px 0 -2px #7f1d1d, 0 0 10px rgba(239,68,68,.5); }
.sm-btns { display: flex; gap: 5px; }
.sm-btns span { width: 9px; height: 9px; border-radius: 50%;
  background: color-mix(in srgb, var(--accent) 80%, #000); box-shadow: 0 0 8px var(--accent); }

.sm-cabboard { border-top: 1px solid #2b1c47; margin-top: .2rem; padding-top: .4rem;
  font-family: ui-monospace, 'Courier New', monospace; font-size: .68rem; }
.sm-row { display: flex; align-items: center; gap: .4rem; padding: .06rem 0; }
.sm-rank { color: #7c6aa0; width: 1em; }
.sm-who { color: #f0abfc; letter-spacing: 1px; }
.sm-score { margin-left: auto; color: #e0d4ff; }
.sm-row:first-child .sm-who { color: #fbbf24; }
.sm-more { display: block; width: 100%; margin-top: .3rem; padding: .2rem 0 0; cursor: pointer;
  background: none; border: 0; border-top: 1px dashed #2b1c47; color: #8b7bb0;
  font: inherit; font-size: .6rem; letter-spacing: 1px; text-transform: uppercase; }
.sm-more:hover { color: var(--accent); }

.sm-hof { margin-top: 3rem; text-align: center; border-top: 1px solid rgba(124,58,237,.3); padding-top: 2rem; }
.sm-hof h2 { font-family: var(--font-cinzel), 'Cinzel', Georgia, serif; font-size: 1.8rem; color: #e9d5ff;
  text-shadow: 0 0 20px #c084fc; letter-spacing: 2px; }
.sm-hof-sub { color: #a78bfa; font-size: .85rem; margin-bottom: 1.2rem; }
.sm-hof-empty { color: #7c6aa0; font-style: italic; }
.sm-hof-list { list-style: none; max-width: 520px; margin: 0 auto; padding: 0;
  font-family: ui-monospace, 'Courier New', monospace; }
.sm-hof-list li { display: flex; align-items: center; gap: .8rem; padding: .45rem .8rem;
  border-bottom: 1px solid rgba(124,58,237,.14); font-size: .95rem; }
.sm-hof-list li:nth-child(1) { background: rgba(251,191,36,.08); }
.sm-hof-rank { color: #a78bfa; width: 1.5em; text-align: right; font-weight: 700; }
.sm-hof-who { color: #f0abfc; letter-spacing: 2px; width: 3.2em; }
.sm-hof-list li:nth-child(1) .sm-hof-who { color: #fbbf24; }
.sm-hof-score { color: #e9d5ff; min-width: 5em; text-align: right; }
.sm-hof-game { margin-left: auto; color: #8b7bb0; font-size: .8rem; }
`;

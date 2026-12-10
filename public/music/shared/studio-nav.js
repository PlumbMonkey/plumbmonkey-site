/* ============================================================
   Music Sandbox — one menu for moving between the instruments.

   Each instrument page carried the site's room bar and, at most, a link to
   its sibling (DM-2's header offers only "Open SY-2"). There was no way from
   one instrument to the Song View, the first-generation instruments, or back
   to the music room without going through the browser's back button.

   This adds a ☰ button, bottom-left, on every instrument page. It opens a
   short list of every place in the sandbox, grouped, with the current one
   marked. Inside the /music/dm1 and /music/sy1 frames the links move the top
   window, to the wrapping routes, so the address bar always says where you
   are and the site bar stays.

   Load with defer on any page in /music:
     <script src="/music/shared/studio-nav.js" defer></script>
   ============================================================ */
(function () {
  "use strict";
  if (document.getElementById("pm-studio-nav")) return;

  var framed = window.top !== window.self;

  // Where each place lives. `match` lists every path that IS that place, so
  // the framed standalone page and its wrapping route both mark it current.
  var GROUPS = [
    { title: "The room", items: [
      { label: "Music room", sub: "Back to the 3D room", href: "/music",
        match: ["/music", "/music/", "/music/viewer.html"] },
      { label: "Studio guide", sub: "What each instrument does", href: "/music/studio",
        match: ["/music/studio", "/music/studio/"] },
    ] },
    { title: "Second generation", items: [
      { label: "DM-2", sub: "Rhythm machine", href: "/music/dm1",
        match: ["/music/dm1", "/music/stave/dm2/", "/music/stave/dm2/index.html"] },
      { label: "SY-2", sub: "Polyphonic synthesizer", href: "/music/sy1",
        match: ["/music/sy1", "/music/stave/", "/music/stave/index.html"] },
    ] },
    { title: "First generation", items: [
      { label: "DM-1", sub: "Rhythm machine", href: "/music/drum-machine/index.html",
        match: ["/music/drum-machine/", "/music/drum-machine/index.html"] },
      { label: "SY-1", sub: "Synth & sequencer", href: "/music/synth/index.html",
        match: ["/music/synth/", "/music/synth/index.html"] },
    ] },
    { title: "Arrange", items: [
      { label: "Song View", sub: "Put your beats and riffs together", href: "/music/song/index.html",
        match: ["/music/song/", "/music/song/index.html"] },
    ] },
  ];

  var here = location.pathname.replace(/\/+$/, "/");
  function isHere(item) {
    return item.match.some(function (p) { return p === here || p === location.pathname; });
  }

  var css =
    "#pm-studio-nav{position:fixed;left:14px;bottom:max(14px,env(safe-area-inset-bottom));z-index:2147483000;" +
      "font:500 13px/1.3 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;color:#ece6f6}" +
    "#pm-studio-nav>button{all:unset;box-sizing:border-box;cursor:pointer;display:flex;align-items:center;gap:8px;" +
      "height:42px;padding:0 14px 0 12px;border-radius:999px;background:rgba(14,11,24,.92);" +
      "border:1px solid rgba(167,139,250,.55);box-shadow:0 6px 24px rgba(0,0,0,.45);" +
      "font:700 12px system-ui,sans-serif;letter-spacing:.1em;text-transform:uppercase;color:#e9ddff}" +
    "#pm-studio-nav>button:hover,#pm-studio-nav>button:focus-visible{background:rgba(40,28,70,.96);" +
      "box-shadow:0 0 0 2px #a78bfa,0 6px 24px rgba(0,0,0,.45)}" +
    "#pm-studio-nav>button b{font-size:17px;letter-spacing:0;line-height:1}" +
    "#pm-studio-nav .menu{position:absolute;left:0;bottom:52px;width:min(270px,calc(100vw - 28px));" +
      "max-height:calc(100vh - 90px);overflow:auto;padding:6px;border-radius:14px;background:rgba(14,11,24,.97);" +
      "border:1px solid rgba(167,139,250,.35);box-shadow:0 14px 44px rgba(0,0,0,.6)}" +
    "#pm-studio-nav .menu[hidden]{display:none}" +
    "#pm-studio-nav h3{margin:8px 10px 4px;font:700 10px system-ui,sans-serif;letter-spacing:.16em;" +
      "text-transform:uppercase;color:#8f86a8}" +
    "#pm-studio-nav a{display:block;padding:7px 10px;border-radius:9px;color:#f1ecfa;text-decoration:none}" +
    "#pm-studio-nav a small{display:block;color:#958cad;font-size:11.5px}" +
    "#pm-studio-nav a:hover,#pm-studio-nav a:focus-visible{background:rgba(167,139,250,.16);outline:none}" +
    "#pm-studio-nav a[aria-current=page]{background:rgba(167,139,250,.9);color:#140d24}" +
    "#pm-studio-nav a[aria-current=page] small{color:#2b1f47}" +
    "@media print{#pm-studio-nav{display:none}}";

  function build() {
    var style = document.createElement("style");
    style.textContent = css;
    document.head.appendChild(style);

    var wrap = document.createElement("nav");
    wrap.id = "pm-studio-nav";
    wrap.setAttribute("aria-label", "Music Sandbox");

    var btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", "pm-studio-menu");
    btn.innerHTML = "<b aria-hidden=\"true\">☰</b> Studio";
    btn.title = "Move to another instrument, the Song View or the music room";

    var menu = document.createElement("div");
    menu.className = "menu";
    menu.id = "pm-studio-menu";
    menu.hidden = true;

    GROUPS.forEach(function (g) {
      var h = document.createElement("h3");
      h.textContent = g.title;
      menu.appendChild(h);
      g.items.forEach(function (it) {
        var a = document.createElement("a");
        a.href = it.href;
        a.innerHTML = "";
        a.appendChild(document.createTextNode(it.label));
        var s = document.createElement("small");
        s.textContent = it.sub;
        a.appendChild(s);
        if (isHere(it)) a.setAttribute("aria-current", "page");
        if (framed) {
          // Same origin by construction: every href is a site path.
          a.addEventListener("click", function (e) {
            e.preventDefault();
            window.top.location.href = it.href;
          });
        }
        menu.appendChild(a);
      });
    });

    function setOpen(open) {
      menu.hidden = !open;
      btn.setAttribute("aria-expanded", String(open));
      if (open) {
        var cur = menu.querySelector("[aria-current=page]") || menu.querySelector("a");
        if (cur) cur.focus({ preventScroll: true });
      }
    }
    btn.addEventListener("click", function () { setOpen(menu.hidden); });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !menu.hidden) { setOpen(false); btn.focus(); }
    });
    document.addEventListener("pointerdown", function (e) {
      if (!menu.hidden && !wrap.contains(e.target)) setOpen(false);
    });

    wrap.appendChild(menu);
    wrap.appendChild(btn);
    document.body.appendChild(wrap);
  }

  if (document.body) build();
  else document.addEventListener("DOMContentLoaded", build);
})();

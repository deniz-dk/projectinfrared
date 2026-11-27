/* Project Infrared: first-party visit counting for the admin panel.
   No cookies and no third parties: a random id in localStorage (vid) and one per visit in sessionStorage (sid).
   Events go to the Supabase function public.track(), which takes the account from the signed-in session.
   Off on file:// previews and test browsers, for people who send Global Privacy Control,
   and on any device where the admin turned counting off. */
const IRT = (() => {
  const on =
    /^https:$/.test(location.protocol) &&
    /(^|\.)projectinfrared\.org$/.test(location.hostname) &&
    !navigator.webdriver &&
    !navigator.globalPrivacyControl &&
    !/bot|crawl|spider|slurp|preview|headless|lighthouse/i.test(navigator.userAgent);
  const get = (st, k) => { try { return st.getItem(k); } catch (e) { return null; } };
  const put = (st, k, v) => { try { st.setItem(k, v); } catch (e) {} };
  const rid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const off = () => get(localStorage, "ir-notrack") === "1";
  let vid = get(localStorage, "ir-vid");
  if (!vid) { vid = rid(); put(localStorage, "ir-vid", vid); }
  // A visit ends when the tab closes or after 30 minutes without activity
  let sid = get(sessionStorage, "ir-sid");
  const last = +get(sessionStorage, "ir-last") || 0;
  let fresh = false;
  if (!sid || Date.now() - last > 30 * 60 * 1000) { sid = rid(); put(sessionStorage, "ir-sid", sid); fresh = true; }
  const ua = navigator.userAgent;
  const device = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? "tablet" : /Mobi|iPhone|Android/i.test(ua) ? "phone" : "desktop";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung" : /Firefox\//.test(ua) ? "Firefox" : /CriOS|Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Other";
  const os = /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "Other";
  let tz = "";
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
  const base = { vid, sid, device, browser, os, tz, lang: (navigator.language || "").slice(0, 20), w: Math.round(screen.width || innerWidth) };
  let ref = "";
  if (fresh) {
    const q = new URLSearchParams(location.search);
    const utm = q.get("utm_source") || q.get("ref");
    try {
      const r = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
      ref = utm ? "utm:" + utm.slice(0, 60) : r && !/projectinfrared\.org$/.test(r) ? r : "";
    } catch (e) {}
  }
  let q = [];
  let timer = null;
  const page = () => {
    const h = (location.hash || "#home").split("/")[0];
    return h === "#" ? "#home" : h.slice(0, 200);
  };
  function send(beacon) {
    clearTimeout(timer);
    timer = null;
    if (!q.length || off()) { q = []; return; }
    const body = JSON.stringify({ e: q.splice(0, 40) });
    const tok = typeof Acct !== "undefined" && Acct.sb && Acct.user ? irToken() : null;
    const url = (typeof ACCT_CFG !== "undefined" ? ACCT_CFG.url : "") + "/rest/v1/rpc/track";
    const key = typeof ACCT_CFG !== "undefined" ? ACCT_CFG.key : "";
    if (!key || key.startsWith("__")) return;
    try {
      fetch(url, { method: "POST", keepalive: !!beacon, headers: { "Content-Type": "application/json", apikey: key, Authorization: "Bearer " + (tok || key) }, body }).catch(() => {});
    } catch (e) {}
    if (q.length) send(beacon);
  }
  function add(kind, extra) {
    if (!on || off()) return;
    put(sessionStorage, "ir-last", String(Date.now()));
    q.push(Object.assign({ kind, page: page() }, base, extra || {}));
    if (q.length >= 20) send();
    else if (!timer) timer = setTimeout(send, kind === "view" ? 2500 : 4000);
  }
  // Time on page: only while the tab is visible
  let shown = Date.now(), spent = 0, cur = null;
  const flushTime = () => {
    if (!cur) return;
    const s = Math.round((spent + (document.hidden ? 0 : Date.now() - shown)) / 1000);
    if (s >= 2) q.push(Object.assign({ kind: "time", page: cur, secs: s }, base));
    spent = 0;
    shown = Date.now();
  };
  function view() {
    flushTime();
    cur = page();
    const slug = (location.hash.split("/")[1] || "").slice(0, 60);
    add("view", Object.assign(slug ? { label: slug } : {}, ref ? { ref } : {}));
    ref = "";
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      spent += Date.now() - shown;
      flushTime();
      send(true);
    } else shown = Date.now();
  });
  addEventListener("pagehide", () => { flushTime(); send(true); });
  return { on, add, view, send, off };
})();
function irToken() {
  try {
    const k = Object.keys(localStorage).find((x) => /^sb-.*-auth-token$/.test(x));
    const v = k && JSON.parse(localStorage.getItem(k));
    return (v && (v.access_token || (v.currentSession && v.currentSession.access_token))) || null;
  } catch (e) { return null; }
}
function irTrack(kind, label) {
  IRT.add(kind, label ? { label: String(label).slice(0, 200) } : null);
}
(function () {
  if (!IRT.on) return;
  setTimeout(() => IRT.view(), 600); // after the first render and the sign-in check
  addEventListener("hashchange", () => setTimeout(() => IRT.view(), 50));
  // Tabs, page tools and links that leave the site
  document.addEventListener(
    "click",
    (e) => {
      const t = e.target.closest && e.target.closest('[role="tab"], [data-act], a[href^="http"]');
      if (!t) return;
      if (t.getAttribute("role") === "tab") return irTrack("tab", t.textContent.trim().slice(0, 40));
      const act = t.dataset.act;
      if (act) {
        const kind = { link: "share", note: "note", print: "print", feedback: "report" }[act];
        if (kind) irTrack(kind);
        return;
      }
      try {
        const u = new URL(t.href);
        if (!/projectinfrared\.org$/.test(u.hostname)) irTrack("outbound", u.hostname.replace(/^www\./, "") + u.pathname.slice(0, 80));
      } catch (err) {}
    },
    true,
  );
  // Searches: what people type in the sidebar search once they pause
  let st = null;
  document.addEventListener("input", (e) => {
    if (!e.target || e.target.id !== "q") return;
    clearTimeout(st);
    const v = e.target.value.trim();
    if (v.length >= 2) st = setTimeout(() => irTrack("search", v.toLowerCase().slice(0, 60)), 1500);
  });
  // Favorites added and removed
  if (typeof setShortlist === "function") {
    const _set = setShortlist;
    setShortlist = function (a) {
      const before = typeof shortlist === "function" ? shortlist() : [];
      _set(a);
      if (typeof Acct !== "undefined" && (Acct.pulling || !Acct.user)) return; // merging saved favorites at sign-in isn't a new save
      const after = typeof shortlist === "function" ? shortlist() : [];
      after.filter((k) => !before.includes(k)).forEach((k) => irTrack("save", k));
      before.filter((k) => !after.includes(k)).forEach((k) => irTrack("unsave", k));
    };
  }
  // Quiz finished: the top match
  if (typeof QZ === "object" && QZ && typeof QZ.save === "function") {
    const _save = QZ.save;
    QZ.save = function (o) {
      try { if (o && o.top && o.top[0]) irTrack("quiz", o.top[0].id); } catch (e) {}
      return _save.apply(this, arguments);
    };
  }
})();

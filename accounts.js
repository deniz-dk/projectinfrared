/* ============================================================
   ACCOUNTS (hosted site only): email/password sign-in through Supabase,
   shortlist + tier weights + sidebar sort synced to the account, and a feedback form.
   Logged-out visitors can still browse everything; saving a shortlist, using custom
   tiers across the site and sending feedback ask them to log in.
   ============================================================ */
const ACCT_CFG = {
  url: "__SUPABASE_URL__",
  key: "__SUPABASE_KEY__",
};
/* One account works on Project Infrared, Project UltraViolet and Project Gamma (same Supabase project).
   Each site keeps its own data; public.site_members records which sites an account has joined. */
const ACCT_SITE = "infrared";
const ACCT_SISTERS = ["Project UltraViolet", "Project Gamma"];
const ACCT_SISTER_TXT = ACCT_SISTERS.join(" or ");

/* Small logos of the sister sites, under log-in and sign-up. Each opens that site in a new tab. */
const ACCT_SIS_LOGOS = [
  { name: "Project UltraViolet", url: "https://projectuv.com", svg: (g) => `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8b5cf6"/><stop offset=".55" stop-color="#6366f1"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs><circle cx="32" cy="32" r="28" fill="none" stroke="url(#${g})" stroke-width="5"/><text x="32" y="41.4" text-anchor="middle" font-family="Archivo, sans-serif" font-weight="800" style="font-stretch:112%" font-size="26" fill="url(#${g})">uV</text>` },
  { name: "Project Gamma", url: "https://deniz-dk.github.io/projectgamma/", svg: (g) => `<defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d4ff3a"/><stop offset=".55" stop-color="#22c55e"/><stop offset="1" stop-color="#14b8a6"/></linearGradient></defs><circle cx="32" cy="32" r="28" fill="none" stroke="url(#${g})" stroke-width="5"/><path d="M21.6 41.71Q16.74 41.71 14.26 39.42Q11.77 37.14 11.77 32.46Q11.77 29.39 13.03 27.33Q14.29 25.28 16.7 24.25Q19.1 23.23 22.46 23.23Q24.51 23.23 26.31 23.64Q28.1 24.06 29.45 24.88Q30.8 25.7 31.55 26.94Q32.29 28.19 32.29 29.88H27.45Q27.45 29.15 27.06 28.61Q26.67 28.06 26.01 27.71Q25.34 27.36 24.49 27.18Q23.63 27 22.67 27Q21.29 27 20.2 27.31Q19.1 27.62 18.36 28.27Q17.62 28.92 17.25 29.86Q16.87 30.79 16.87 32.01V32.9Q16.87 34.61 17.51 35.73Q18.14 36.85 19.36 37.4Q20.59 37.94 22.38 37.94Q23.89 37.94 25.03 37.59Q26.18 37.24 26.81 36.58Q27.45 35.91 27.45 34.98V34.85H21.94V31.52H32.31V41.4H29.4L28.93 39.4Q28.05 40.18 26.93 40.7Q25.81 41.22 24.5 41.46Q23.19 41.71 21.6 41.71ZM40.4 41.71Q39.36 41.71 38.4 41.53Q37.43 41.35 36.68 40.91Q35.93 40.46 35.51 39.7Q35.09 38.93 35.09 37.76Q35.09 36.2 35.85 35.25Q36.6 34.3 38.02 33.82Q39.44 33.34 41.37 33.17Q43.31 33 45.7 33V32.38Q45.7 31.68 45.39 31.25Q45.08 30.82 44.45 30.6Q43.83 30.38 42.89 30.38Q42.14 30.38 41.5 30.52Q40.87 30.66 40.49 30.95Q40.11 31.23 40.11 31.68V31.88H35.59Q35.56 31.78 35.56 31.69Q35.56 31.6 35.56 31.47Q35.56 30.25 36.42 29.32Q37.28 28.4 38.95 27.89Q40.63 27.39 43.02 27.39Q45.26 27.39 46.87 27.84Q48.48 28.3 49.35 29.28Q50.23 30.27 50.23 31.88V37.55Q50.23 37.99 50.45 38.27Q50.67 38.54 51.08 38.54H52.23V41.24Q51.89 41.37 51.19 41.54Q50.49 41.71 49.6 41.71Q48.51 41.71 47.8 41.46Q47.08 41.22 46.68 40.8Q46.27 40.39 46.09 39.84H45.91Q45.29 40.39 44.48 40.81Q43.67 41.24 42.66 41.48Q41.65 41.71 40.4 41.71ZM41.88 38.72Q42.48 38.72 43.14 38.57Q43.8 38.41 44.39 38.1Q44.97 37.79 45.34 37.33Q45.7 36.88 45.7 36.28V35.42Q43.67 35.42 42.32 35.63Q40.97 35.84 40.29 36.27Q39.62 36.69 39.62 37.4Q39.62 37.89 39.93 38.19Q40.24 38.49 40.76 38.61Q41.28 38.72 41.88 38.72Z" fill="url(#${g})"/>` }
];

/* ---------- one-tap sign-in from a sister site ----------
   "Continue with X" sends you to site X (#sso-go=<this site>.<state>). If you're signed in there, X asks the sso
   function for a one-time 60-second code and sends you straight back (#sso-back=<code>.<state>). This site checks the
   state it saved, swaps the code for a one-time sign-in token and signs you in. Addresses come only from SSO_SITES;
   no session token ever goes in an address. */
const SSO_SITES = {
  ir: { name: "Project Infrared", short: "Infrared", url: "https://projectinfrared.org/" },
  uv: { name: "Project UltraViolet", short: "UltraViolet", url: "https://projectuv.com/" },
  ga: { name: "Project Gamma", short: "Gamma", url: "https://deniz-dk.github.io/projectgamma/" },
};
const SSO_ME = "ir";
const SSO_IN = (() => {
  const h = location.hash;
  const g = /^#sso-go=(ir|uv|ga)\.([0-9a-f]{32})$/.exec(h), b = /^#sso-back=([0-9a-f]{64})\.([0-9a-f]{32})$/.exec(h);
  if (!g && !b) return null;
  try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
  return g ? (g[1] === SSO_ME ? null : { go: g[1], st: g[2] }) : { code: b[1], st: b[2] };
})();
const ssoHex = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => x.toString(16).padStart(2, "0")).join("");
function ssoStart(to) {
  if (!SSO_SITES[to] || to === SSO_ME) return;
  const st = ssoHex(16);
  try { sessionStorage.setItem("sso-st", st); sessionStorage.removeItem("sso-go"); } catch (e) {}
  location.href = SSO_SITES[to].url + "#sso-go=" + SSO_ME + "." + st;
}
function ssoPending() {
  try {
    const p = JSON.parse(sessionStorage.getItem("sso-go") || "null");
    if (p && SSO_SITES[p.go] && Date.now() - p.t < 300000) return p;
    sessionStorage.removeItem("sso-go");
  } catch (e) {}
  return null;
}
let ssoBusy = false;
async function ssoIssue(p) {
  if (ssoBusy) return;
  ssoBusy = true;
  try { sessionStorage.removeItem("sso-go"); } catch (e) {}
  const { data, error } = await Acct.sb.functions.invoke("sso", { body: { action: "issue", to: p.go } });
  if (error || !data || !/^[0-9a-f]{64}$/.test(data.code || "")) return (ssoBusy = false), ssoFail();
  location.replace(SSO_SITES[p.go].url + "#sso-back=" + data.code + "." + p.st);
}
async function ssoRedeem(p) {
  let ok = false;
  try { ok = sessionStorage.getItem("sso-st") === p.st; sessionStorage.removeItem("sso-st"); } catch (e) {}
  if (!ok) return ssoFail();
  const { data, error } = await Acct.sb.functions.invoke("sso", { body: { action: "redeem", code: p.code } });
  if (error || !data || !data.token_hash) return ssoFail();
  const r = await Acct.sb.auth.verifyOtp({ token_hash: data.token_hash, type: "magiclink" });
  if (r.error) ssoFail();
}
/* After the first session check: finish what the address asked for */
let ssoRan = false;
function ssoRun(signedIn) {
  if (ssoRan || !SSO_IN) return;
  ssoRan = true;
  if (SSO_IN.code) return ssoRedeem(SSO_IN);
  if (signedIn) return ssoIssue(SSO_IN);
  try { sessionStorage.setItem("sso-go", JSON.stringify({ go: SSO_IN.go, st: SSO_IN.st, t: Date.now() })); } catch (e) {}
  ssoLogin("Log in to continue to " + SSO_SITES[SSO_IN.go].name + ".");
}
/* Someone just signed in here: if a sister site was waiting on it, send them back */
function ssoOnSignIn() {
  const p = ssoPending();
  if (p) ssoIssue(p);
}
function ssoLine() {
  return `<p class="acctalt acctsso">Signed in on a sister site? ` + Object.keys(SSO_SITES).filter((k) => k !== SSO_ME)
    .map((k) => `<button type="button" data-sso="${k}">Continue with ${SSO_SITES[k].short}</button>`).join(" · ") + `</p>`;
}
document.addEventListener("click", (e) => {
  const b = e.target.closest && e.target.closest("[data-sso]");
  if (b) { e.preventDefault(); ssoStart(b.dataset.sso); }
});
function ssoLogin(note) { openAcct("login", note); }
function ssoFail() { openAcct("msg", ["That didn’t work", "Try Continue again, or log in with your email and password."]); }

let acctSisLogosN = 0;
function acctSisLogos() {
  return `<p class="acctsislogos">` + ACCT_SIS_LOGOS.map((s) => {
    const g = "sislg" + (++acctSisLogosN);
    return `<a href="${s.url}" target="_blank" rel="noopener" title="${s.name}" aria-label="${s.name} (opens in a new tab)"><svg width="22" height="22" viewBox="0 0 64 64" aria-hidden="true">${s.svg(g)}</svg></a>`;
  }).join("") + `</p>`;
}
const Acct = { sb: null, user: null, on: false, pulling: false, prefs: {}, legacy: false, reports: [], reportsErr: null };
const acctEsc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const acctHome = () => location.origin + location.pathname;

/* ---------- sync ---------- */
/* Only the fields this tab actually changed are sent. Before, every save wrote the whole row from this tab's
   copy, so a tab opened before you took the quiz (or edited notes) on another device would wipe that out the
   next time it saved anything. Acct.synced holds what the account had at the last read or save. */
const acctKey = (v) => JSON.stringify(v === undefined ? null : v, (k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, y) => ((o[y] = x[y]), o), {}) : x));
let acctPushTimer = null;
function acctPush() {
  if (!Acct.user || Acct.pulling || Acct.guest) return;
  clearTimeout(acctPushTimer);
  acctPushTimer = setTimeout(async () => {
    acctPushTimer = null;
    const sb = $("#sortby");
    const row = {
      user_id: Acct.user.id,
      shortlist: shortlist(),
      weights: MYW,
      sort: sb ? sb.value : null,
      updated_at: new Date().toISOString(),
    };
    if (!Acct.legacy) {
      const sl = shortlist();
      Object.assign(row, {
        top_picks: (Acct.prefs.top_picks || []).filter((k) => sl.includes(k)).slice(0, 5),
        notes: Acct.prefs.notes || {},
        quiz: Acct.prefs.quiz || null,
      });
      if (!Acct.noPrep) row.prep = Acct.prefs.prep || null;
    }
    const synced = Acct.synced || {};
    Object.keys(row).forEach((k) => {
      if (k !== "user_id" && k !== "updated_at" && k in synced && acctKey(synced[k]) === acctKey(row[k])) delete row[k];
    });
    Acct.pushing = true;
    let { error } = await Acct.sb.from("user_prefs").upsert(row);
    if (error && "prep" in row && /prep/i.test(error.message)) {
      // The residency-prep database column hasn't been added yet: save everything else.
      Acct.noPrep = true;
      delete row.prep;
      ({ error } = await Acct.sb.from("user_prefs").upsert(row));
    }
    if (error && !Acct.legacy && /column|schema cache/i.test(error.message)) {
      // The account-hub database upgrade hasn't been run yet: keep saving the basics.
      Acct.legacy = true;
      ["top_picks", "notes", "quiz"].forEach((k) => delete row[k]);
      ({ error } = await Acct.sb.from("user_prefs").upsert(row));
      if (hashParts()[0] === "account") renderAccount();
    }
    Acct.pushing = false;
    if (error) console.warn("Couldn't save to your account:", error.message);
    else {
      Acct.synced = Acct.synced || {};
      Object.keys(row).forEach((k) => k !== "user_id" && k !== "updated_at" && (Acct.synced[k] = row[k]));
    }
  }, 500);
}
window.acctPush = acctPush;

/* Invite new visitors to sign up after they've spent a while on specialty pages.
   Only for people who have never signed in on this device, at most once every 14 days, never over another popup. */
const INVITE_AFTER = 45; // seconds on specialty pages, added up across pages
let inviteSecs = 0;
function inviteTick() {
  if (!Acct.on || !Acct.known || Acct.user || document.hidden) return;
  let seen = {};
  try {
    seen = JSON.parse(localStorage.getItem("ir-invite") || "{}");
    if (localStorage.getItem("ir-member")) return; // has signed in here before
  } catch (e) {}
  if (seen.at && Date.now() - seen.at < 14 * 864e5) return;
  const id = hashParts()[0];
  const onSpec = typeof S !== "undefined" && (S.some((x) => x.id === id) || /^sub-/.test(id));
  if (!onSpec) return;
  if (++inviteSecs < INVITE_AFTER) return;
  const d = document.getElementById("acctdlg");
  if (d && d.open) return;
  try { localStorage.setItem("ir-invite", JSON.stringify({ at: Date.now() })); } catch (e) {}
  openAcct("invite");
}
setInterval(inviteTick, 1000);
/* The sister sites this account also uses, as words ("Project Gamma"), or "" if none. */
function acctOther() {
  const N = { ultraviolet: "Project UltraViolet", gamma: "Project Gamma" };
  return (Acct.sites || []).filter((x) => x !== ACCT_SITE && N[x]).map((x) => N[x]).join(" and ");
}
/* Which sites this account has joined. Empty list (not an error) before the shared sign-in database step. */
async function acctSites() {
  const { data, error } = await Acct.sb.rpc("my_sites");
  if (error) return null;
  return Array.isArray(data) ? data : [];
}
/* Signed in: load the account, unless it was made on a sister site and hasn't been used here yet.
   Then nothing is loaded or saved until the person accepts this site's terms (or logs out). */
async function acctEnter() {
  const uid = Acct.user && Acct.user.id;
  const sites = await acctSites();
  if (!Acct.user || Acct.user.id !== uid) return;
  Acct.sites = sites || [ACCT_SITE];
  if (sites && !sites.includes(ACCT_SITE)) {
    Acct.guest = true;
    acctBar();
    const ask = () => {
      const meta = Acct.user.user_metadata || {};
      const from = { ultraviolet: "Project UltraViolet", gamma: "Project Gamma" }[meta.site] || (sites.includes("ultraviolet") ? "Project UltraViolet" : sites.includes("gamma") ? "Project Gamma" : "");
      openAcct("join", from);
      const d = acctDialog();
      const no = d.querySelector("[data-joinno]");
      if (no) no.onclick = () => d.close();
      d.addEventListener("close", () => Acct.guest && acctLogout(), { once: true });
    };
    // A password reset opens its own dialog first; ask once it's done.
    const d = document.getElementById("acctdlg");
    if (d && d.open && d.querySelector('form[data-f="password"]')) d.addEventListener("close", () => setTimeout(ask, 0), { once: true });
    else ask();
    return;
  }
  Acct.guest = false;
  acctPull();
  if (typeof adminCheck === "function") adminCheck();
}
/* ---------- nickname: one per account, kept in the shared sign-in (user_metadata.nickname), so a change on
   Project Infrared, Project UltraViolet or Project Gamma shows on all three. user_prefs.username follows it. ---------- */
const nickClean = (v) => String(v || "").replace(/\s+/g, " ").trim().slice(0, 30);
async function nickShared() {
  try {
    const { data } = await Acct.sb.auth.getUser();
    if (data && data.user) return nickClean((data.user.user_metadata || {}).nickname);
  } catch (e) {}
  return nickClean(Acct.user && (Acct.user.user_metadata || {}).nickname);
}
function nickPublish(v) {
  return Acct.sb.auth.updateUser({ data: { nickname: nickClean(v) || null } }).then(() => {}, () => {});
}
async function acctPull() {
  Acct.pulling = true;
  try {
    const { data, error } = await Acct.sb.from("user_prefs").select("*").eq("user_id", Acct.user.id).maybeSingle();
    if (error) throw error;
    if (data) Acct.legacy = !("top_picks" in data);
    Acct.synced = {};
    if (data) ["shortlist", "weights", "sort", "top_picks", "notes", "quiz", "prep"].forEach((k) => k in data && (Acct.synced[k] = data[k]));
    Acct.pulledAt = Date.now();
    Acct.prefs = {
      username: (data && data.username) || null,
      top_picks: (data && Array.isArray(data.top_picks) && data.top_picks) || [],
      notes: (data && data.notes && typeof data.notes === "object" && data.notes) || {},
      comparisons: (data && Array.isArray(data.comparisons) && data.comparisons) || [],
      quiz: (data && data.quiz) || null,
      prep: (data && data.prep && typeof data.prep === "object" && data.prep) || null,
      created_at: (data && data.created_at) || null,
    };
    // The nickname set on any sister site wins; a name set here before nicknames were shared becomes the shared one
    const shared = await nickShared();
    if (shared && shared !== Acct.prefs.username) {
      Acct.prefs.username = shared;
      if (data) Acct.sb.from("user_prefs").update({ username: shared }).eq("user_id", Acct.user.id).then(() => {}, () => {});
    } else if (!shared && Acct.prefs.username) nickPublish(Acct.prefs.username);
    const local = shortlist();
    const remote = data && Array.isArray(data.shortlist) ? data.shortlist : [];
    setShortlist([...new Set(remote.concat(local))].filter((k) => slLabel(k)));
    if (data && data.weights && Array.isArray(data.weights.w) && data.weights.w.length === TIER_DEF.length) MYW = { w: data.weights.w.map((v) => Math.max(0, Math.min(5, +v || 0))), on: !!data.weights.on };
    try { localStorage.setItem("ir-weights", JSON.stringify(MYW)); } catch (e) {}
    const sb = $("#sortby");
    if (data && data.sort && sb && [...sb.options].some((o) => o.value === data.sort)) {
      sb.value = data.sort;
      try { localStorage.setItem("ir-sort", data.sort); } catch (e) {}
    }
  } catch (e) {
    console.warn("Couldn't load your account data:", e.message || e);
  }
  if (typeof Acct.joinMail === "boolean") {
    const P = (Acct.prefs.prep = Acct.prefs.prep || {});
    P.notify = Object.assign({}, P.notify, { email: Acct.joinMail });
    delete Acct.joinMail;
  }
  Acct.pulling = false;
  TIERS = null;
  acctPush(); // writes the merged result back (creates the row on first sign-in)
  refreshAll();
  hubLoadReports();
}
// Coming back to a tab that has sat open a while: reload the account first, so it shows what you did on other devices.
document.addEventListener("visibilitychange", () => {
  if (document.hidden || !Acct.sb || !Acct.user || Acct.pulling || Acct.pushing || acctPushTimer || QZ_STATE) return;
  if (Date.now() - (Acct.pulledAt || 0) < 60000) return;
  acctPull();
});
function refreshAll() {
  const y = window.scrollY;
  buildNav();
  render();
  mark();
  window.scrollTo(0, y);
  acctBar();
}

/* ---------- sidebar account row ---------- */
function acctBar() {
  if (typeof topAcct === "function") topAcct(); // the top bar's Log in button or initial
  let el = document.querySelector(".acctbar");
  if (!el) {
    document.querySelector(".brand-sub").insertAdjacentHTML("afterend", '<div class="acctbar"></div>');
    el = document.querySelector(".acctbar");
  }
  if (!Acct.on) {
    el.remove();
    return;
  }
  el.classList.toggle("in", !!Acct.user);
  // Phone menu bar: show the user's initial once logged in, the generic icon otherwise
  const pb = document.querySelector(".profbtn");
  if (pb) {
    const ini = Acct.user ? (Acct.prefs.username || Acct.user.email || "?")[0].toUpperCase() : "";
    pb.classList.toggle("in", !!Acct.user);
    pb.innerHTML = Acct.user ? `<span class="profini">${acctEsc(ini)}</span>` : hsvg("user");
    pb.setAttribute("aria-label", Acct.user ? "Your profile" : "Log in or create an account");
  }
  const onProfile = hashParts()[0] === "account";
  el.innerHTML = Acct.user
    ? `<div class="acctglow" aria-hidden="true"></div><div class="acctwho"><span class="acctdot" aria-hidden="true">${acctEsc((Acct.prefs.username || Acct.user.email)[0].toUpperCase())}</span><span class="acctid"><span class="acctmail" title="${acctEsc(Acct.prefs.username || Acct.user.email)}">${acctEsc(Acct.prefs.username || Acct.user.email.split("@")[0])}</span><span class="acctsub">${shortlist().length} favorite${shortlist().length === 1 ? "" : "s"}</span></span></div><button type="button" class="acctprofile" data-a="account"${onProfile ? ' aria-current="page"' : ""}>${hsvg("user")}<span>Profile</span><svg class="acctarrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button><div class="acctlinks"><button type="button" data-a="feedback">Send feedback</button><button type="button" data-a="logout">Log out</button></div>`
    : `<div class="acctlinks out"><button type="button" class="acctprimary" data-a="signup">Create account</button><button type="button" data-a="login">Log in</button></div><p class="acctwhy">Free account: save favorites, keep notes, build your own tiers and send feedback.</p>`;
  el.querySelectorAll("button[data-a]").forEach(
    (b) =>
      (b.onclick = () => {
        const a = b.dataset.a;
        if (a === "logout") acctLogout();
        else if (a === "account") location.hash = "account";
        else openAcct(a);
      }),
  );
}

/* ---------- dialog ---------- */
function acctDialog() {
  let d = document.getElementById("acctdlg");
  if (!d) {
    document.body.insertAdjacentHTML("beforeend", '<dialog id="acctdlg" aria-labelledby="accttitle"><button type="button" class="acctx" aria-label="Close">✕</button><div class="acctbody"></div></dialog>');
    d = document.getElementById("acctdlg");
    d.querySelector(".acctx").onclick = () => d.close();
    d.addEventListener("click", (e) => {
      if (e.target === d) d.close();
    });
    window.addEventListener("hashchange", () => d.open && d.close());
  }
  return d;
}
const pwField = (id, label, auto) =>
  `<label class="acctf"><span>${label}</span><span class="pwwrap"><input id="${id}" type="password" autocomplete="${auto}" required minlength="8"><button type="button" class="pwshow" data-for="${id}">Show</button></span></label>`;
const VIEWS = {
  login: (why) => `<button type="button" class="acctnew" data-go="signup"><span><b>New here?</b> Create a free account</span><span aria-hidden="true">→</span></button><h2 id="accttitle">Log in</h2>${why ? `<p class="acctnote">${acctEsc(why)}</p>` : ""}
    <form data-f="login"><label class="acctf"><span>Email</span><input id="a_email" type="email" autocomplete="email" required></label>${pwField("a_pw", "Password", "current-password")}
    <p class="accterr" role="alert"></p><button class="btn acctgo" type="submit">Log in</button></form>
    <p class="acctsis">Have an account on ${ACCT_SISTER_TXT}? It works here too.</p>
    <p class="acctalt"><button type="button" data-go="forgot">Forgot your password?</button> · <button type="button" data-go="signup">Create an account</button></p>${ssoLine()}${acctSisLogos()}`,
  signup: (why) => `<h2 id="accttitle">Create your account</h2><p class="acctnote">${why ? acctEsc(why) + " " : ""}Free. Your favorites, notes and tiers follow you to any device, and you can send feedback and corrections.</p>
    <form data-f="signup"><label class="acctf"><span>Email</span><input id="a_email" type="email" autocomplete="email" required></label>${pwField("a_pw", "Password (8+ characters)", "new-password")}
    <label class="acctcheck"><input id="a_terms" type="checkbox" required><span>I’m 16 or older and agree to the <a href="#terms" target="_blank" rel="noopener">Terms of Use</a> and <a href="#privacy" target="_blank" rel="noopener">Privacy Policy</a>. I understand this site gives general information, not career, financial or legal advice.</span></label>
    <label class="acctcheck"><input id="a_mail" type="checkbox" checked><span>Email me the Sunday newsletter with news for my favorite specialties. You can turn this off any time.</span></label>
    <p class="accterr" role="alert"></p><button class="btn acctgo" type="submit">Create account</button></form>
    <p class="acctalt">Already have an account here, or on ${ACCT_SISTER_TXT}? <button type="button" data-go="login">Log in</button></p>${ssoLine()}${acctSisLogos()}`,
  // First time an account made on a sister site is used here: accept this site's terms before anything is saved.
  join: (from) => `<h2 id="accttitle">Welcome to Project Infrared</h2><p class="acctnote">You’re signed in with ${from ? `the account you made on <b>${acctEsc(from)}</b>` : "your account"}. Same email and password; your Project Infrared favorites, notes and tiers are kept separately.</p>
    <form data-f="join"><label class="acctcheck"><input id="a_terms" type="checkbox" required><span>I’m 16 or older and agree to Project Infrared’s <a href="#terms" target="_blank" rel="noopener">Terms of Use</a> and <a href="#privacy" target="_blank" rel="noopener">Privacy Policy</a>. I understand this site gives general information, not career, financial or legal advice.</span></label>
    <label class="acctcheck"><input id="a_mail" type="checkbox"><span>Email me the Sunday newsletter with news for my favorite specialties. You can turn this off any time.</span></label>
    <p class="accterr" role="alert"></p><button class="btn acctgo" type="submit">Continue</button></form>
    <p class="acctalt"><button type="button" data-joinno>Not now, log me out</button></p>`,
  // Sign-up with an email that already has an account (here or on a sister site): say nothing either way.
  existing: (email) => `<h2 id="accttitle">Check your email</h2><p class="acctnote">If <b>${acctEsc(email)}</b> is new, we’ve sent a code to confirm it. If you already have an account here or on ${ACCT_SISTER_TXT}, log in with that email and password instead.</p>
    <button type="button" class="btn acctgo" data-go="login">Log in</button>
    <p class="acctalt"><button type="button" data-go="forgot">Forgot your password?</button></p>`,
  forgot: () => `<h2 id="accttitle">Reset your password</h2><p class="acctnote">We’ll email you a link. Open it on this device and browser.</p>
    <form data-f="forgot"><label class="acctf"><span>Email</span><input id="a_email" type="email" autocomplete="email" required></label>
    <p class="accterr" role="alert"></p><button class="btn acctgo" type="submit">Send reset link</button></form>
    <p class="acctalt"><button type="button" data-go="login">Back to log in</button></p>`,
  password: (why) => `<h2 id="accttitle">${why === "reset" ? "Choose a new password" : "Change your password"}</h2>
    <form data-f="password">${pwField("a_pw", "New password (8+ characters)", "new-password")}${pwField("a_pw2", "Confirm new password", "new-password")}
    <p class="accterr" role="alert"></p><button class="btn acctgo" type="submit">Save password</button></form>`,
  feedback: () => `<h2 id="accttitle">Send feedback</h2><p class="acctnote">Spotted a wrong number, have data to share, or an idea? It goes straight to the team.</p>
    <form data-f="feedback"><label class="acctf"><span>What kind?</span><select id="a_kind"><option value="error">Something on the site is wrong</option><option value="data">I have data or a source to suggest</option><option value="idea">Feature idea</option><option value="other">Something else</option></select></label>
    <label class="acctf"><span>Page</span><input id="a_page" type="text" maxlength="200"></label>
    <label class="acctf"><span>Message</span><textarea id="a_msg" rows="6" minlength="5" maxlength="4000" required placeholder="What’s wrong, and what should it say? A link to a source helps."></textarea></label>
    <p class="accterr" role="alert"></p><button class="btn acctgo" type="submit">Send</button></form>`,
  verify: (email) => `<h2 id="accttitle">Check your email</h2><p class="acctnote">We sent an email to <b>${acctEsc(email)}</b>. Tap <b>Confirm my email</b> in it, or type the code from the email here. Check spam if it isn’t there.</p>
    <form data-f="verify" data-email="${acctEsc(email)}"><label class="acctf"><span>Code from the email</span><input id="a_code" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,12}" maxlength="12" required></label>
    <p class="accterr" role="alert"></p><button class="btn acctgo" type="submit">Confirm</button></form>
    <p class="acctalt"><button type="button" data-resend>Send a new email</button> · <button type="button" data-go="signup">Use a different email</button></p>`,
  confirmlink: () => `<h2 id="accttitle">Confirm your email</h2><p class="acctnote">One more tap and your account is ready.</p>
    <form data-f="confirmlink"><p class="accterr" role="alert"></p><button class="btn acctgo" type="submit">Confirm my email</button></form>`,
  invite: () => acctPerks(true),
  msg: (t) => `<h2 id="accttitle">${t[0]}</h2><p class="acctnote">${t[1]}</p><button type="button" class="btn acctgo" data-close>OK</button>`,
  unsub: (t) => `<h2 id="accttitle">Unsubscribe?</h2><p class="acctnote">${ACCT_UNSUB[t]}</p><button type="button" class="btn acctgo" data-unsub>Confirm unsubscribe</button><button type="button" class="tbtn" data-close>Cancel</button>`,
};
/* Left panel of the sign-up dialog: what an account unlocks */
function acctPerks(invite) {
  const P = [
    ["compass", "Specialty match quiz", "Your top five matches, why they fit, and the best fellowship in each."],
    ["star", "Favorites, notes and your own tiers", "Star specialties, rank your picks and weight what matters to you."],
    ["up", "Residency prep", "Your CaRMS timeline, checklist, programs and a draft rank list."],
    ["chat", "My News and The Sunday", "News for your favorite specialties, and a weekly newsletter if you want it."],
  ];
  const ring = typeof qzRing === "function" ? qzRing : (p) => `<b>${p}%</b>`;
  return `<div class="acctperks" role="complementary" aria-label="What you get with an account">
    <p class="perkkick">Free account</p>
    <h3 class="perkhead">See the whole picture</h3>
    <div class="perkart" aria-hidden="true">
      <div class="perkcard pc1">${ring(94, 44)}<span class="pbars"><i></i><i></i></span></div>
      <div class="perkcard pc2">${ring(88, 38)}<span class="pbars"><i></i><i></i></span></div>
      <div class="perkchip c1">★ Favorites</div><div class="perkchip c2">S Tier</div>
    </div>
    <ul class="perklist">${P.map(([i, t, d]) => `<li><span class="perkico">${hsvg(i)}</span><span><b>${t}</b><small>${d}</small></span></li>`).join("")}</ul>
    ${invite ? `<div class="perkcta"><button type="button" class="perkgo" data-go="signup">Create a free account</button><button type="button" class="perklater" data-close>Maybe later</button><p class="perkfine">Free, takes 30 seconds. Already have one? <button type="button" data-go="login">Log in</button></p></div>` : ""}
  </div>`;
}
/* Unsubscribe links in emails open the site with ?unsub=<token>&t=<type>; the member confirms here. */
const ACCT_UNSUB = {
  remind: "This stops CaRMS deadline reminders.",
  weekly: "This stops the Sunday newsletter.",
  news: "This stops site news emails.",
  all: "This stops every email from Project Infrared, apart from account emails like password resets.",
};
function acctUnsub(u, t) {
  openAcct("unsub", t);
  const b = acctDialog().querySelector("[data-unsub]");
  if (!b) return;
  b.onclick = async () => {
    b.disabled = true;
    let ok = false;
    try {
      const r = await fetch(`${ACCT_CFG.url}/functions/v1/notify?u=${encodeURIComponent(u)}&t=${encodeURIComponent(t)}`, { method: "POST", headers: { "Content-Type": "text/plain" }, body: "confirm=1" });
      ok = r.ok;
    } catch (e) {}
    openAcct("msg", ok ? ["You’re unsubscribed", "You can turn emails back on any time in your settings."] : ["That link didn’t work", "It didn’t match an account. You can change your emails in your settings."]);
  };
}
function openAcct(view, arg) {
  if ((view === "feedback" || view === "password") && !Acct.user && arg !== "reset") {
    return openAcct("login", view === "feedback" ? "Log in to send feedback." : "");
  }
  const d = acctDialog();
  d.classList.toggle("acctwide", view === "signup");
  d.classList.toggle("acctinvite", view === "invite");
  d.querySelector(".acctbody").innerHTML = view === "signup" ? `<div class="acctsplit">${acctPerks()}<div class="acctside">${VIEWS.signup(arg)}</div></div>` : VIEWS[view](arg);
  d.querySelectorAll("[data-go]").forEach((b) => (b.onclick = () => openAcct(b.dataset.go)));
  d.querySelectorAll("[data-close]").forEach((b) => (b.onclick = () => d.close()));
  d.querySelectorAll("[data-resend]").forEach(
    (b) =>
      (b.onclick = async () => {
        const vf = d.querySelector('form[data-f="verify"]'), err = vf && vf.querySelector(".accterr");
        if (!vf) return;
        b.disabled = true;
        const { error } = await Acct.sb.auth.resend({ type: "signup", email: vf.dataset.email, options: { emailRedirectTo: acctHome() + "?confirmed=1" } });
        if (err) err.textContent = error ? errText(error) : "Sent. Use the newest email; older codes stop working.";
        setTimeout(() => (b.disabled = false), 30000);
      }),
  );
  d.querySelectorAll(".pwshow").forEach(
    (b) =>
      (b.onclick = () => {
        const i = document.getElementById(b.dataset.for);
        i.type = i.type === "password" ? "text" : "password";
        b.textContent = i.type === "password" ? "Show" : "Hide";
      }),
  );
  const pg = d.querySelector("#a_page");
  if (pg) {
    const k = pageKey && pageKey();
    const L = k && slLabel(k);
    pg.value = (L ? L.name + (L.parent ? " (" + L.parent + ")" : "") + " · " : "") + "#" + hashParts().filter(Boolean).join("/");
  }
  const f = d.querySelector("form");
  if (f) f.onsubmit = (e) => (e.preventDefault(), submitAcct(f.dataset.f, f));
  if (!d.open) d.showModal();
  const first = d.querySelector("input:not([type=checkbox]),textarea,button.acctgo");
  // On phones, don't pop the keyboard open straight away; it would cover the dialog
  if (first && !matchMedia("(pointer: coarse)").matches) first.focus({ preventScroll: true });
  else if (first && first.tagName === "BUTTON") first.focus({ preventScroll: true });
  else { d.tabIndex = -1; d.focus({ preventScroll: true }); }
  d.scrollTop = 0;
  acctFitVV();
}
/* Keep the dialog inside the part of the screen the on-screen keyboard leaves visible */
function acctFitVV() {
  const d = document.getElementById("acctdlg"), vv = window.visualViewport;
  if (!d || !vv) return;
  const kb = window.innerHeight - vv.height > 120;
  if (d.open && kb) {
    d.style.margin = `${Math.round(vv.offsetTop + 8)}px auto auto`;
    d.style.maxHeight = `${Math.round(vv.height - 16)}px`;
    d.style.overflowY = "auto";
    const a = document.activeElement;
    if (a && d.contains(a) && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) a.scrollIntoView({ block: "center" });
  } else {
    d.style.margin = d.style.maxHeight = d.style.overflowY = "";
  }
}
if (window.visualViewport) {
  visualViewport.addEventListener("resize", acctFitVV);
  visualViewport.addEventListener("scroll", acctFitVV);
}
const ERRS = [
  [/invalid login credentials/i, "That email and password don’t match. Check both, or reset your password."],
  [/email not confirmed/i, "Confirm your email first: open the link we sent you. Check spam if it isn’t there."],
  [/otp_expired|token has expired|expired or is invalid|invalid.*(otp|token)|link is invalid/i, "That code or link has expired or was already used. Send yourself a new email and use the newest one."],
  [/rate limit|too many|security purposes/i, "Too many tries. Wait a minute and try again."],
  [/password should be|weak/i, "Choose a stronger password: at least 8 characters, ideally a short phrase."],
  [/same.*password|different from the old/i, "Your new password has to be different from the old one."],
  [/fetch|network/i, "Couldn’t reach the server. Check your connection and try again."],
];
const errText = (e) => (ERRS.find(([re]) => re.test((e && e.message) || "")) || [, (e && e.message) || "Something went wrong. Try again."])[1];
async function submitAcct(kind, f) {
  const err = f.querySelector(".accterr"),
    go = f.querySelector(".acctgo"),
    v = (id) => (f.querySelector("#" + id) || {}).value || "";
  err.textContent = "";
  go.disabled = true;
  const label = go.textContent;
  go.textContent = "Working…";
  const done = () => {
    go.disabled = false;
    go.textContent = label;
  };
  try {
    if (kind === "login") {
      const { error } = await Acct.sb.auth.signInWithPassword({ email: v("a_email").trim(), password: v("a_pw") });
      if (error) throw error;
      irTrack("login");
      acctDialog().close();
    } else if (kind === "signup") {
      if (v("a_pw").length < 8) throw new Error("Password should be at least 8 characters.");
      const email = v("a_email").trim();
      if (!document.getElementById("a_terms").checked) throw new Error("Please agree to the Terms of Use and Privacy Policy to create an account.");
      const consent = { privacy_version: typeof PRIVACY_VERSION === "string" ? PRIVACY_VERSION : "", terms_version: typeof TERMS_VERSION === "string" ? TERMS_VERSION : "", privacy_accepted_at: new Date().toISOString(), email_ok: !!(document.getElementById("a_mail") || {}).checked, email_ok_at: new Date().toISOString() };
      const { data, error } = await Acct.sb.auth.signUp({ email, password: v("a_pw"), options: { emailRedirectTo: acctHome() + "?confirmed=1", data: Object.assign({ site: ACCT_SITE }, consent) } });
      if (error) throw error;
      if (data.user && Array.isArray(data.user.identities) && !data.user.identities.length) return openAcct("existing", email);
      irTrack("signup");
      if (data.session) acctDialog().close();
      else openAcct("verify", email);
    } else if (kind === "verify") {
      const token = v("a_code").replace(/\D/g, "");
      if (token.length < 6) throw new Error("Type the code from the email (6 digits).");
      const { error } = await Acct.sb.auth.verifyOtp({ email: f.dataset.email, token, type: "signup" });
      if (error) throw error;
      openAcct("msg", ["You’re in", "Your email is confirmed and you’re signed in. Save specialties with the star button and they’ll follow you to any device."]);
    } else if (kind === "confirmlink") {
      const q = new URLSearchParams(location.search);
      const { error } = await Acct.sb.auth.verifyOtp({ token_hash: q.get("token_hash"), type: ["signup", "email", "recovery", "email_change", "invite", "magiclink"].includes(q.get("type")) ? q.get("type") : "signup" });
      try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {}
      if (error) return openAcct("msg", ["That link didn’t work", "It has expired or was already used. Try logging in: if your email is confirmed, you’re all set. If not, sign up again with the same email to get a new code."]);
      openAcct("msg", ["You’re in", "Your email is confirmed and you’re signed in. Save specialties with the star button and they’ll follow you to any device."]);
    } else if (kind === "join") {
      if (!document.getElementById("a_terms").checked) throw new Error("Please agree to the Terms of Use and Privacy Policy to continue.");
      const mail = !!(document.getElementById("a_mail") || {}).checked;
      const { data, error } = await Acct.sb.rpc("join_site", { p_site: ACCT_SITE, p_consent: { terms: true, email_ok: mail, terms_version: typeof TERMS_VERSION === "string" ? TERMS_VERSION : "", privacy_version: typeof PRIVACY_VERSION === "string" ? PRIVACY_VERSION : "" } });
      if (error) throw error;
      if (data !== true && !(await acctSites()).includes(ACCT_SITE)) throw new Error("That didn’t go through. Try again.");
      Acct.guest = false;
      Acct.joinMail = mail;
      acctDialog().close();
      acctPull();
      if (typeof adminCheck === "function") adminCheck();
      openAcct("msg", ["You’re all set", "Save specialties with the star button and they’ll follow you to any device."]);
    } else if (kind === "forgot") {
      const email = v("a_email").trim();
      const { error } = await Acct.sb.auth.resetPasswordForEmail(email, { redirectTo: acctHome() + "?reset=1" });
      if (error) throw error;
      openAcct("msg", ["Check your email", `If an account exists for <b>${acctEsc(email)}</b>, a reset link is on its way. Open it in this browser.`]);
    } else if (kind === "password") {
      if (v("a_pw").length < 8) throw new Error("Password should be at least 8 characters.");
      if (v("a_pw") !== v("a_pw2")) throw new Error("The two passwords don’t match.");
      const { error } = await Acct.sb.auth.updateUser({ password: v("a_pw") });
      if (error) throw error;
      openAcct("msg", ["Password saved", "Use your new password next time you log in."]);
    } else if (kind === "feedback") {
      const msg = v("a_msg").trim();
      if (msg.length < 5) throw new Error("Add a little more detail.");
      const { error } = await Acct.sb.from("feedback").insert({ kind: v("a_kind"), page: v("a_page").slice(0, 200), message: msg.slice(0, 4000), email: Acct.user.email });
      if (error) throw error;
      irTrack("feedback", v("a_kind"));
      openAcct("msg", ["Thanks, that’s sent", "Every report is read. Corrections usually show up in the next update."]);
    }
  } catch (e) {
    err.textContent = errText(e);
    done();
  }
}
async function acctLogout() {
  irTrack("logout");
  IRT.send(true);
  await Acct.sb.auth.signOut();
  acctAfterSignOut();
}
function acctAfterSignOut() {
  Acct.user = null;
  Acct.guest = false;
  Acct.sites = null;
  Acct.admin = false;
  Acct.prefs = {};
  Acct.reports = [];
  // Clear this browser's copies so the next person on a shared computer doesn't see them.
  setShortlist([]);
  MYW = { w: TIER_DEF.slice(), on: false };
  try {
    localStorage.removeItem("ir-weights");
    localStorage.removeItem("ir-shortlist");
    localStorage.removeItem("ir-quiz-draft"); localStorage.removeItem("ir-quiz-draft2");
  } catch (e) {}
  QZ_STATE = null;
  TIERS = null;
  // Don't leave them on a page that only makes sense signed in
  if (["account", "quiz", "prep"].includes(hashParts()[0])) {
    try { history.replaceState(null, "", "#home"); } catch (e) { location.hash = "home"; }
  }
  refreshAll();
}

/* ---------- hooks into the site (called at the end of the hub module) ---------- */
function acctInit() {
  if (!window.supabase || !window.supabase.createClient || ACCT_CFG.url.startsWith("__")) return; // library blocked or not configured: site works without accounts
  Acct.sb = window.supabase.createClient(ACCT_CFG.url, ACCT_CFG.key, {
    auth: { flowType: "pkce", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true },
  });
  Acct.on = true;

  // Saving to the shortlist and keeping custom tiers need an account.
  const _set = setShortlist;
  setShortlist = function (a) {
    _set(a);
    acctPush();
  };
  document.addEventListener(
    "click",
    (e) => {
      if (Acct.user) return;
      const t = e.target.closest && e.target.closest('[data-act="save"], #won, [data-act="feedback"]');
      if (!t) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openAcct(
        "login",
        t.id === "won" ? "Log in to use your own tiers across the site." : t.dataset.act === "feedback" ? "Log in to send feedback." : "Log in to save specialties to your favorites.",
      );
    },
    true,
  );
  // "Report a problem" button on every specialty and fellowship page
  const _tools = addPageTools;
  addPageTools = function () {
    _tools();
    const bar = document.querySelector("#main .pagetools");
    if (bar && !bar.querySelector('[data-act="feedback"]')) {
      bar.insertAdjacentHTML(
        "beforeend",
        `<button type="button" class="ptool" data-act="feedback" aria-label="Report a problem on this page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/></svg><span>Report</span></button>`,
      );
      bar.querySelector('[data-act="feedback"]').onclick = () => openAcct("feedback");
    }
    addNoteBadge();
  };

  // Links that come back from emails: ?confirmed=1, ?reset=1, or ?error=…
  const q = new URLSearchParams(location.search);
  const tokenHash = q.get("token_hash");
  const flag = tokenHash ? null : q.get("reset") ? "reset" : q.get("confirmed") ? "confirmed" : null;
  const urlErr = q.get("error_description") || new URLSearchParams(location.hash.slice(1)).get("error_description");
  const unsubU = /^[0-9a-f-]{36}$/i.test(q.get("unsub") || "") ? q.get("unsub") : null;
  const unsubT = ACCT_UNSUB[q.get("t")] ? q.get("t") : "remind";
  let handled = false;
  const cleanUrl = () => {
    try { history.replaceState(null, "", location.pathname + (location.hash && !/error|access_token/.test(location.hash) ? location.hash : "")); } catch (e) {}
  };

  Acct.sb.auth.onAuthStateChange((event, session) => {
    const before = Acct.user && Acct.user.id;
    Acct.user = session ? session.user : null;
    if (Acct.user) try { localStorage.setItem("ir-member", "1"); } catch (e) {}
    if (event === "PASSWORD_RECOVERY") {
      handled = true;
      setTimeout(() => openAcct("password", "reset"), 0);
    }
    if ((Acct.user && Acct.user.id) !== before) {
      // Supabase advises not awaiting other Supabase calls inside this callback
      setTimeout(() => (Acct.user ? acctEnter() : ((Acct.guest = false), acctBar())), 0);
      if (Acct.user) setTimeout(ssoOnSignIn, 0);
    }
  });
  Acct.sb.auth.getSession().then(({ data }) => {
    Acct.user = data.session ? data.session.user : null;
    if (Acct.user) try { localStorage.setItem("ir-member", "1"); } catch (e) {}
    Acct.known = true; // now we know whether someone is signed in
    ssoRun(!!Acct.user);
    acctBar();
    if (!Acct.user && hashParts()[0] === "account" && !flag && !urlErr) renderAccount(); // shows the log-in popup
    if (tokenHash) {
      if (Acct.user) { cleanUrl(); openAcct("msg", ["You’re signed in", "Your email is already confirmed."]); }
      else openAcct("confirmlink");
    } else if (unsubU) {
      acctUnsub(unsubU, unsubT);
    } else if (urlErr) {
      openAcct("msg", ["That link didn’t work", "It has expired or was already used. Links expire after an hour and work once; request a new one if you need to."]); // fixed text: the URL can be crafted by anyone
    } else if (flag === "reset" && !handled) {
      if (Acct.user) openAcct("password", "reset");
      else openAcct("msg", ["Open the link in the same browser", "For security, reset links only work in the browser where you asked for them. Request a new link here."]);
    } else if (flag === "confirmed") {
      openAcct(
        "msg",
        Acct.user
          ? ["You’re in", "Your email is confirmed and you’re signed in. Save specialties with the star button and they’ll follow you to any device."]
          : ["Email confirmed", "Your account is ready. Log in to start saving favorites."],
      );
    }
    if (flag || urlErr || unsubU) cleanUrl();
  });
  // Dashboard route, and the save-comparison button on the compare page
  const _render = render;
  render = function () {
    if (hashParts()[0] === "prep" && Acct.user) {
      location.replace("#account/residency"); // residency prep now lives in the profile
      return;
    }
    if (hashParts()[0] === "prep") {
      document.body.classList.remove("is-home");
      renderPrep();
      afterRender();
      window.scrollTo(0, 0);
      return;
    }
    if (hashParts()[0] === "account") {
      document.body.classList.remove("is-home");
      renderAccount();
      afterRender();
      window.scrollTo(0, 0);
      return;
    }
    _render();
  };
  // The quiz lives in the profile: results save to the account, and you need to be signed in to take it.
  QZ.load = () => (Acct.user ? Acct.prefs.quiz || null : null);
  QZ.save = (o) => {
    Acct.prefs.quiz = o;
    acctPush();
  };
  QZ.name = () => (Acct.user && Acct.prefs.username ? Acct.prefs.username : "");
  QZ.exit = "account";
  QZ.gate = () =>
    Acct.user
      ? null
      : `<section class="qzintro"><div class="qzintrotext"><p class="qzkicker">Specialty match quiz</p><h1>Find the specialty that fits you</h1>
        <p class="qzlede">${QZ_Q.length} questions about how you think, work, handle pressure and want to live. You’ll get your top five specialty matches, why each one fits, and the best-fit fellowship inside each.</p>
        <p class="qzlede">The quiz lives in your profile, so your results are saved and you can come back to them on any device. Accounts are free.</p>
        <div class="qzrow"><button type="button" class="btn" data-acct-open="signup">Create a free account</button><button type="button" class="tbtn" data-acct-open="login">Log in</button></div></div>
        <div class="qzintroart" aria-hidden="true">${[94, 88, 83].map((p, i) => `<div class="qzghost" style="--d:${i}">${qzRing(p, 46)}<span><i></i><i></i></span></div>`).join("")}</div></section>`;
  document.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-acct-open]");
    if (b) openAcct(b.dataset.acctOpen, b.dataset.acctOpen === "signup" ? "" : "Log in to take the quiz and save your results.");
  });
  // "Your dashboard" in the sidebar, and a Manage link on the shortlist heading
  const _nav = buildNav;
  buildNav = function () {
    _nav();
    if (!Acct.user) return;
    acctBar(); // keeps the favorites count on the profile card current
  };
  // Phones: a profile button next to the search button
  const mn = document.querySelector(".mobile-nav .drawerbtn");
  if (mn && !document.querySelector(".profbtn")) {
    mn.insertAdjacentHTML("afterend", `<button type="button" class="profbtn" aria-label="Profile">${hsvg("user")}</button>`);
    document.querySelector(".profbtn").onclick = () => (Acct.user ? (location.hash = "account") : openAcct("login"));
  }
  window.addEventListener("hashchange", acctBar);
  acctBar();
  buildNav();
  render();
}

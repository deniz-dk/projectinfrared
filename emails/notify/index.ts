// Project Infrared: daily reminder emails (Supabase Edge Function "notify").
// Runs once a day from a schedule. Sends, only to members who turned the switch on:
//  - CaRMS deadline reminders: 7 days before and the day before each deadline in their match year
//  - Interview reminders: the day before any interview date they entered in Residency prep
//  - The Sunday newsletter (on Sundays, Toronto time): news and page changes for each member's favorites,
//    top stories from across Canada, and site news for those who want it
// Also handles unsubscribe links: GET ?u=<token>&t=remind|weekly|news|all redirects to the site to confirm;
// POST (the site's confirm button, or a mail app's one-click unsubscribe) turns that email off.
// Test: POST {"preview_to":"you@example.com"} with the secret sends that account this week's newsletter now (not logged).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const SITE = "https://projectinfrared.org";
const FROM = "Project Infrared <noreply@projectinfrared.org>";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const RESEND = Deno.env.get("RESEND_API_KEY")!;
// The schedule secret lives in Supabase Vault (name "notify_cron_secret"). The daily job reads it from there, and so
// does this function, through public.notify_cron_secret(), which only the service role can call. To rotate it, change
// the value in Vault; warm copies of this function pick it up within 10 minutes.
let CRON = "", CRON_AT = 0;
async function cronSecret() {
  if (CRON && Date.now() - CRON_AT < 6e5) return CRON;
  const { data, error } = await sb.rpc("notify_cron_secret");
  if (!error && typeof data === "string" && data.length >= 32) { CRON = data; CRON_AT = Date.now(); }
  return CRON;
}
const SELF = Deno.env.get("SUPABASE_URL")! + "/functions/v1/notify";
const CORS = { "Access-Control-Allow-Origin": SITE, "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "content-type", Vary: "Origin" };

// Keep in step with PREP_TL in the site (prep.js). Dated steps only.
const TL: Record<string, { id: string; t: string; n: string; d: string }[]> = {
  "2027": [
    { id: "refs", t: "Reference letters due", n: "Referees submit in CaRMS Online by 9 p.m. ET.", d: "2026-11-25" },
    { id: "file", t: "File review opens", n: "Programs start reading applications.", d: "2026-11-26" },
    { id: "int", t: "National interview period starts", n: "Runs to February 7. Most interviews are virtual.", d: "2027-01-16" },
    { id: "rol", t: "Rank order lists due", n: "Applicants submit by 3 p.m. ET. This deadline is firm.", d: "2027-02-18" },
    { id: "match", t: "Match day", n: "Results in CaRMS Online at noon ET.", d: "2027-03-02" },
  ],
  "2028": [
    { id: "open", t: "Applications open", n: "CaRMS Online opens for the 2028 match.", d: "2027-09-08" },
    { id: "refs", t: "Reference letters due", n: "Referees submit in CaRMS Online by 9 p.m. ET.", d: "2027-11-24" },
    { id: "file", t: "File review opens", n: "Programs start reading applications.", d: "2027-11-25" },
    { id: "int", t: "National interview period starts", n: "Runs to February 6. Most interviews are virtual.", d: "2028-01-15" },
    { id: "match", t: "Match day", n: "Results in CaRMS Online at noon ET.", d: "2028-03-01" },
  ],
};

const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const torontoToday = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Toronto" }).split(",")[0]);
const daysUntil = (iso: string) => Math.round((new Date(iso + "T00:00:00").getTime() - torontoToday().getTime()) / 864e5);
const nice = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" });

// Constant-time string compare for the schedule secret
function safeEq(a: string, b: string) {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return d === 0;
}

function email(heading: string, kicker: string, items: { t: string; when: string; n: string }[], unsub: string) {
  const rows = items
    .map((i) => `<tr><td style="padding:12px 0;border-bottom:1px solid #ececef"><b style="font-size:16px;color:#141416">${esc(i.t)}</b><br><span style="font-size:14px;color:#c8102e;font-weight:700">${esc(i.when)}</span><br><span style="font-size:14px;color:#5e6168;line-height:1.5">${esc(i.n)}</span></td></tr>`)
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"></head><body style="margin:0;padding:0;background:#f4f4f5">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #dddde1;border-radius:16px;overflow:hidden;font-family:'Public Sans',Helvetica,Arial,sans-serif;color:#141416">
<tr><td style="background:#0b0b0d;padding:22px 28px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="${SITE}/icon-192.png" width="36" height="36" alt="" style="display:block;border:0;border-radius:9px"></td><td style="padding-left:12px;font-family:'Archivo Narrow','Arial Narrow',Arial,sans-serif;font-weight:800;font-size:19px;letter-spacing:.5px;text-transform:uppercase;color:#fff">Project Infrared</td></tr></table></td></tr>
<tr><td style="padding:30px 28px 8px"><p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#c8102e">${esc(kicker)}</p>
<h1 style="margin:0 0 14px;font-family:'Archivo Narrow','Arial Narrow',Arial,sans-serif;font-weight:800;font-size:30px;line-height:1.05;text-transform:uppercase">${esc(heading)}</h1>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:22px"><tr><td style="border-radius:10px;background:#c8102e"><a href="${SITE}/#prep" style="display:inline-block;padding:13px 22px;font-size:15px;font-weight:700;color:#fff;text-decoration:none;border-radius:10px">Open my residency prep</a></td></tr></table></td></tr>
<tr><td style="padding:22px 28px 26px"><p style="margin:0;padding-top:16px;border-top:1px solid #ececef;font-size:12px;line-height:1.6;color:#8a8d94">You’re getting this because CaRMS deadline reminders are on in your Project Infrared settings. Dates come from CaRMS’s published timeline; always confirm in CaRMS Online.<br><a href="${unsub}" style="color:#8a8d94">Unsubscribe from deadline reminders</a> · <a href="${SITE}/#account/notifications" style="color:#8a8d94">Email settings</a><br>Project Infrared · London, Ontario, Canada</p></td></tr>
</table></td></tr></table></body></html>`;
}

async function send(to: string, subject: string, html: string, unsub: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to, subject, html, headers: { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
}


const UNSUB_MSG: Record<string, [string, string]> = {
  remind: ["remind", "You won’t get CaRMS deadline reminders any more."],
  weekly: ["changes", "You won’t get the Sunday newsletter any more."],
  news: ["news", "You won’t get site news emails any more."],
  all: ["email", "You won’t get any more emails from Project Infrared, apart from account emails like password resets."],
};
async function unsubscribe(token: string, t: string) {
  const { data } = await sb.from("user_prefs").select("user_id, prep").eq("email_token", token).maybeSingle();
  if (!data) return false;
  const prep = { ...(data.prep || {}) };
  if (t === "remind") prep.remind = false;
  else prep.notify = { ...(prep.notify || {}), [UNSUB_MSG[t][0]]: false };
  await sb.from("user_prefs").update({ prep }).eq("user_id", data.user_id);
  return true;
}

// Consent: send nothing unless the member turned email on in Notifications, or ticked the box at sign-up on Infrared.
const emailOk = (prep: any, meta: any) => {
  const e = prep && prep.notify ? prep.notify.email : undefined;
  // The sign-up box counts only for accounts made on Infrared (UltraViolet and Gamma sign-ups share this account list)
  return e === true || (e == null && !!meta && meta.email_ok === true && (!meta.site || meta.site === "infrared"));
};

/* ---------- Daily: CaRMS deadline and interview reminders ---------- */
async function runReminders() {
  const { data: rows, error } = await sb.from("user_prefs").select("user_id, prep, email_token").not("prep", "is", null);
  if (error) throw new Error(error.message);
  let sent = 0;
  const log: string[] = [];
  for (const r of rows || []) {
    const P = r.prep || {};
    if (P.applying === false || P.remind === false) continue;
    const year = String(P.year || "2027");
    const due: { key: string; t: string; when: string; n: string }[] = [];
    for (const s of TL[year] || []) {
      const d = daysUntil(s.d);
      if (d === 7 || d === 1) due.push({ key: `${year}-${s.id}-${d}`, t: s.t, when: d === 1 ? `Tomorrow, ${nice(s.d)}` : `In one week, ${nice(s.d)}`, n: s.n });
    }
    for (const p of P.progs || []) {
      if (p.date && daysUntil(p.date) === 1 && p.status !== "no") due.push({ key: `int-${p.k}-${p.date}`, t: "Interview tomorrow", when: nice(p.date), n: "Good luck. Your program details are in Residency prep." });
    }
    if (!due.length) continue;
    // Skip anything already sent
    const { data: done } = await sb.from("email_log").select("key").eq("user_id", r.user_id).in("key", due.map((x) => x.key));
    const fresh = due.filter((x) => !(done || []).some((d) => d.key === x.key));
    if (!fresh.length) continue;
    const { data: au } = await sb.auth.admin.getUserById(r.user_id);
    const to = au?.user?.email;
    if (!to || !emailOk(P, au?.user?.user_metadata)) continue;
    const unsub = `${SELF}?u=${r.email_token}&t=remind`;
    const subject = fresh.length === 1 ? `${fresh[0].t}: ${fresh[0].when.split(",")[0].toLowerCase()}` : `${fresh.length} CaRMS dates coming up`;
    try {
      await send(to, subject.charAt(0).toUpperCase() + subject.slice(1), email(fresh.length === 1 ? fresh[0].t : "Coming up", `${year} match reminder`, fresh, unsub), unsub);
      await sb.from("email_log").insert(fresh.map((x) => ({ user_id: r.user_id, key: x.key })));
      sent++;
    } catch (e) {
      log.push(String(e));
    }
  }
  return { sent, errors: log };
}

/* ---------- Sunday newsletter ---------- */
// Page names come from the live site (projectinfrared.org/names.json, written by build.py), so they always match it
let NAMES: Record<string, string> = {};
async function loadNames() {
  if (Object.keys(NAMES).length) return;
  try {
    const r = await fetch(`${SITE}/names.json`);
    if (r.ok) NAMES = await r.json();
  } catch (_e) { /* fall back to page keys */ }
}
const baseOf = (k: string) => (/^sub-([a-z]+)-\d+$/.exec(k) || [, k])[1] as string;
const pageHref = (k: string) => {
  const m = /^sub-([a-z]+)-(\d+)$/.exec(k);
  return `${SITE}/#${m ? `sub-${m[1]}-${m[2]}` : k}/news`;
};
const short = (k: string) => (NAMES[k] || k).replace(/ \(.*\)$/, "");
const torontoDay = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto" }); // YYYY-MM-DD
const isSundayToronto = () => new Date().toLocaleDateString("en-US", { timeZone: "America/Toronto", weekday: "short" }) === "Sun";
const shortDate = (iso: string) => new Date(iso.slice(0, 10) + "T12:00:00").toLocaleDateString("en-CA", { month: "short", day: "numeric" });

type News = { id: string; published: string; specs: string[]; kind: string; title: string; summary: string; source: string; url: string; image: string | null; top: boolean };
type Upd = { id: string; day: string; specs: string[]; kind: string; title: string; body: string };

async function weekData() {
  const since = new Date(Date.now() - 7 * 864e5).toISOString();
  const [n, u] = await Promise.all([
    sb.from("news_items").select("*").gte("added_at", since).order("published", { ascending: false }).limit(400),
    sb.from("site_updates").select("*").gte("day", since.slice(0, 10)).order("day", { ascending: false }).limit(200),
  ]);
  if (n.error) throw new Error("news_items: " + n.error.message);
  if (u.error) throw new Error("site_updates: " + u.error.message);
  return { news: (n.data || []) as News[], upd: (u.data || []) as Upd[] };
}

// Does a story or change tagged with "specs" belong to favorite f? Exact page, a subspecialty of a starred
// specialty, or the parent specialty of a starred subspecialty.
// Residency-only pages (integrated CCFP-EM and three pathology residencies) also take news from the pages they belong with
const REL: Record<string, string[]> = { fmem: ["sub-fm-7", "em"], hempath: ["sub-pathology-3", "pathology"], micro: ["sub-pathology-2", "pathology"], dcp: ["pathology"] };
const touches = (specs: string[], f: string) => specs.some((s) => s === f || baseOf(s) === f || s === baseOf(f) || (REL[f] || []).includes(s) || (REL[s] || []).includes(f));

const sum1 = (t: string, n = 120) => (t.length > n ? t.slice(0, t.lastIndexOf(" ", n)).replace(/[,;:]$/, "") + "…" : t);
// Same layout as Project UltraViolet's Sunday email: a dark header band, a white body, and one card per story
// with a coloured band (the site's news-card colour for its topic) carrying the source. Light only, like uV.
const FONT = "Helvetica,Arial,sans-serif";
const INK = "#1a1214", MUTE = "#4e4448", DIM = "#8a7f83", LINE = "#ece4e6", RED = "#c8102e", BG = "#f6f3f4";
const BRAND = "linear-gradient(90deg,#c8102e,#ff4a5c)";
// Topic: [label, dark end, light end] (the site's news-card colours)
const KIND: Record<string, [string, string, string]> = {
  policy: ["Policy", "#1b3f61", "#2b5c8a"],
  match: ["Match", "#8e0b20", "#c8102e"],
  pay: ["Pay", "#1f5a38", "#2e7d4f"],
  business: ["Business & tax", "#155f3e", "#1f8a5b"],
  jobs: ["Jobs", "#7a5107", "#a8700a"],
  opportunity: ["Opportunity", "#4a3390", "#6a4bc4"],
  research: ["Research", "#156363", "#1f8a8a"],
  tech: ["Technology", "#1d5aa3", "#2b7bd9"],
  politics: ["Politics", "#563590", "#7a4cc2"],
  trend: ["Trend", "#a3360b", "#d9480f"],
  news: ["News", "#43464c", "#5e6168"],
};
const kindOf = (k: string) => (KIND[k] ? k : "news");
const safeUrl = (u: string) => (/^https:\/\//i.test(u || "") ? u : SITE + "/#account/news");

// One card: coloured band with the source, then topic label, headline, our summary and a link
function cardHtml(band: [string, string], bandText: string, label: string, labelColor: string, meta: string, title: string, body: string, href: string, linkText: string) {
  const url = esc(safeUrl(href));
  return `<tr><td style="padding:0 0 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${LINE};border-radius:14px;overflow:hidden;background:#ffffff">
<tr><td style="background:${band[0]};background-image:linear-gradient(135deg,${band[0]},${band[1]});padding:14px 18px"><span style="font:800 11px/1.2 ${FONT};letter-spacing:1.4px;text-transform:uppercase;color:#ffffff">${esc(bandText)}</span></td></tr>
<tr><td style="padding:14px 18px 16px"><p style="margin:0 0 6px;font:800 11px ${FONT};letter-spacing:1.3px;text-transform:uppercase;color:${labelColor}">${esc(label)}${meta ? `<span style="color:${DIM};font-weight:600;letter-spacing:0;text-transform:none"> · ${esc(meta)}</span>` : ""}</p>
<a href="${url}" style="font:700 17px/1.3 ${FONT};color:${INK};text-decoration:none">${esc(title)}</a>
<p style="margin:8px 0 10px;font:15px/1.5 ${FONT};color:${MUTE}">${esc(body)}</p>
<a href="${url}" style="font:700 14px ${FONT};color:${RED};text-decoration:none">${linkText}</a></td></tr></table></td></tr>`;
}
function storyHtml(x: News, tag?: string) {
  const [label, c1, c2] = KIND[kindOf(x.kind)];
  return cardHtml([c1, c2], x.source, label, c1, [shortDate(x.published), tag].filter(Boolean).join(" · "), x.title, sum1(x.summary, 220), x.url, "Read it →");
}
function changesHtml(list: Upd[], label = "Page update", href = `${SITE}/#home`) {
  return list.map((c) => cardHtml(["#8e0b20", "#ff4a5c"], "Project Infrared", label, RED, shortDate(c.day), c.title, sum1(c.body, 220), href, "See the page →")).join("");
}
// Section label (uppercase, grey) with an optional count, its cards, and an optional "more" link
function sectionCard(title: string, count: string, inner: string, btnHref?: string, btnText?: string) {
  return `<tr><td style="padding:18px 0 10px"><p style="margin:0;font:800 12px ${FONT};letter-spacing:1.6px;text-transform:uppercase;color:${DIM}">${esc(title)}${count ? `<span style="font-weight:600;letter-spacing:0;text-transform:none"> · ${esc(count)}</span>` : ""}</p></td></tr>
${inner}${btnHref ? `<tr><td style="padding:0 0 8px"><a href="${esc(btnHref)}" style="font:700 14px ${FONT};color:${RED};text-decoration:none">${esc(btnText || "")} →</a></td></tr>` : ""}`;
}
const smallCard = (inner: string) => `<tr><td style="padding:16px 0 4px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fdf2f4;border:1px solid #f6d5db;border-radius:14px"><tr><td style="padding:14px 18px;font:14px/1.5 ${FONT};color:${MUTE}">${inner}</td></tr></table></td></tr>`;

function weeklyHtml(o: { name: string; dateLine: string; summary: string; favBlocks: string; top: News[]; site: Upd[]; deadline: string; noFavs: boolean; unsub: string }) {
  const title = o.name ? `${o.name}, here’s your week` : "Your week in Canadian medicine";
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>The Sunday</title></head><body style="margin:0;padding:0;background:${BG}">
<div style="display:none;max-height:0;overflow:hidden">${esc(o.summary)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${BG};padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px">
<tr><td style="background:#14070a;background-image:linear-gradient(135deg,#3a0a14,#12070a);border-radius:18px 18px 0 0;padding:24px 26px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="${SITE}/icon-192.png" width="38" height="38" alt="" style="display:block;border:0;border-radius:10px"></td><td style="padding-left:12px;font:800 18px ${FONT};letter-spacing:.6px;text-transform:uppercase;color:#ffffff">Project Infrared</td></tr></table>
<p style="margin:20px 0 4px;font:800 12px ${FONT};letter-spacing:1.8px;text-transform:uppercase;color:#ff9aa6">The Sunday · ${esc(o.dateLine)}</p>
<h1 style="margin:0;font:800 26px/1.15 ${FONT};color:#ffffff">${esc(title)}</h1>
<p style="margin:12px 0 0;font:15px/1.55 ${FONT};color:#ffd0d6">${esc(o.summary)}</p></td></tr>
<tr><td style="background:#ffffff;padding:8px 22px 6px;border-left:1px solid ${LINE};border-right:1px solid ${LINE}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${o.deadline ? smallCard(`<p style="margin:0 0 2px;font:800 11px ${FONT};letter-spacing:1.3px;text-transform:uppercase;color:${RED}">CaRMS deadline</p><p style="margin:0 0 8px;font:15px/1.5 ${FONT};color:${INK}">${o.deadline}</p><a href="${SITE}/#account/residency" style="font:700 14px ${FONT};color:${RED};text-decoration:none">Residency prep →</a>`) : ""}
${o.noFavs ? smallCard(`<b style="color:${INK}">Make this newsletter yours.</b> Star the specialties you follow and each Sunday you’ll get their news and page changes here. <a href="${SITE}/#home" style="color:${RED};font-weight:700;text-decoration:none">Browse specialties →</a>`) : ""}
${o.favBlocks}
${o.top.length ? sectionCard("Across Canada", "for everyone", o.top.map((x) => storyHtml(x, x.specs.length ? short(x.specs[0]) : "")).join("")) : ""}
${o.site.length ? sectionCard("On Project Infrared", "", changesHtml(o.site, "Site news", SITE)) : ""}
</table>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 22px"><tr><td style="border-radius:10px;background:${RED};background-image:${BRAND}"><a href="${SITE}/#account/news" style="display:inline-block;padding:13px 22px;font:700 15px ${FONT};color:#ffffff;text-decoration:none;border-radius:10px">Open My News</a></td></tr></table></td></tr>
<tr><td style="background:#ffffff;border:1px solid ${LINE};border-top:0;border-radius:0 0 18px 18px;padding:0 22px 24px"><p style="margin:0;padding-top:16px;border-top:1px solid #f3eef0;font:12px/1.6 ${FONT};color:${DIM}">
You’re getting this because the Sunday newsletter is on in your Project Infrared settings. Summaries are ours; each card links to its source.<br>
<a href="${o.unsub}" style="color:${DIM}">Unsubscribe</a> · <a href="${o.unsub.replace("t=weekly", "t=all")}" style="color:${DIM}">Stop all emails</a> · <a href="${SITE}/#account/notifications" style="color:${DIM}">Email settings</a> · <a href="${SITE}" style="color:${DIM}">projectinfrared.org</a><br>Project Infrared · London, Ontario, Canada</p></td></tr>
</table></td></tr></table></body></html>`;
}

type Row = { user_id: string; prep: any; email_token: string; shortlist: string[]; username: string | null };
function buildWeekly(r: Row, W: { news: News[]; upd: Upd[] }) {
  const P = r.prep || {}, N = P.notify || {};
  // The member's newsletter choices (Notifications tab): empty lists mean everything
  const wantT: string[] = Array.isArray(N.topics) ? N.topics : [];
  const wantS: string[] = Array.isArray(N.specs) ? N.specs : [];
  const okKind = (k: string) => !wantT.length || wantT.includes(k);
  const allFavs = (Array.isArray(r.shortlist) ? r.shortlist : []).filter((k) => typeof k === "string" && /^[a-z0-9-]{1,40}$/.test(k) && (!Object.keys(NAMES).length || NAMES[k]));
  const favs = wantS.filter((k) => k !== "_all").length ? allFavs.filter((k) => wantS.includes(k)) : wantS.length ? [] : allFavs;
  W = { news: W.news.filter((x) => okKind(x.kind)), upd: W.upd };
  const used = new Set<string>();
  let nStories = 0, nChanges = 0;
  const withNews: string[] = [];
  const blocks = favs
    .map((f) => {
      const all = W.news.filter((x) => !used.has(x.id) && touches(x.specs, f));
      const st = all.slice(0, 2);
      const ch = W.upd.filter((u) => u.kind === "data" && touches(u.specs, f));
      if (!st.length && !ch.length) return "";
      st.forEach((x) => used.add(x.id));
      nStories += st.length;
      nChanges += ch.length;
      withNews.push(short(f));
      const cnt = [all.length ? `${all.length} ${all.length === 1 ? "story" : "stories"}` : "", ch.length ? `${ch.length} page ${ch.length === 1 ? "update" : "updates"}` : ""].filter(Boolean).join(" · ");
      const more = all.length - st.length;
      return sectionCard(NAMES[f] || f, cnt, changesHtml(ch, "Page update", pageHref(f).replace(/\/news$/, "")) + st.map((x) => storyHtml(x)).join(""), pageHref(f), more > 0 ? `${more} more on the ${short(f)} page` : `Open the ${short(f)} page`);
    })
    .join("");
  const top = (wantS.length && !wantS.includes("_all") ? [] : W.news).filter((x) => (x.top || !(x.specs || []).length) && !used.has(x.id)).sort((a, b) => Number(b.top) - Number(a.top)).slice(0, favs.length ? 3 : 5); // big stories and news for all of medicine
  const site = N.news ? W.upd.filter((u) => u.kind === "site") : [];
  if (!blocks && !top.length && !site.length) return null;

  const quiet = favs.filter((f) => !withNews.includes(short(f))).length;
  const parts: string[] = [];
  if (nStories) parts.push(`${nStories} ${nStories === 1 ? "story" : "stories"}`);
  if (nChanges) parts.push(`${nChanges} page ${nChanges === 1 ? "change" : "changes"}`);
  const summary = !favs.length
    ? "The week’s top stories across Canadian medicine, for students, residents and practising physicians."
    : parts.length
      ? `${parts.join(" and ")} for ${withNews.slice(0, 3).join(", ")}${withNews.length > 3 ? ` and ${withNews.length - 3} more` : ""}.${quiet ? ` Nothing new this week for your ${quiet === 1 ? "other favorite" : `other ${quiet} favorites`}.` : ""}`
      : `A quiet week for your ${favs.length} favorite${favs.length === 1 ? "" : "s"}. Here’s what mattered across Canada.`;

  let deadline = "";
  if (P.applying !== false && P.year) {
    const nx = (TL[String(P.year)] || []).find((s) => daysUntil(s.d) >= 0);
    if (nx) {
      const d = daysUntil(nx.d);
      deadline = `<b>${esc(nx.t)}</b> ${d === 0 ? "today" : d === 1 ? "tomorrow" : `in ${d} days`}, ${esc(nice(nx.d))}.`;
    }
  }
  const unsub = `${SELF}?u=${r.email_token}&t=weekly`;
  const dateLine = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto", month: "long", day: "numeric", year: "numeric" });
  const html = weeklyHtml({ name: (r.username || "").trim(), dateLine, summary, favBlocks: blocks, top, site, deadline, noFavs: !allFavs.length, unsub });
  const subject = "Project Infrared · The Sunday";
  return { html, subject, unsub };
}

async function runWeekly(onlyEmail?: string) {
  await loadNames();
  const W = await weekData();
  const key = "weekly-" + torontoDay();
  const { data: rows, error } = await sb.from("user_prefs").select("user_id, prep, email_token, shortlist, username");
  if (error) throw new Error(error.message);
  let sent = 0;
  const log: string[] = [];
  for (const r of (rows || []) as Row[]) {
    const N = (r.prep && r.prep.notify) || {};
    if (!onlyEmail && N.changes === false) continue;
    const { data: au } = await sb.auth.admin.getUserById(r.user_id);
    const to = au?.user?.email;
    if (!to || (onlyEmail && to.toLowerCase() !== onlyEmail.toLowerCase())) continue;
    if (!onlyEmail && !emailOk(r.prep, au?.user?.user_metadata)) continue;
    if (!onlyEmail) {
      const { data: done } = await sb.from("email_log").select("key").eq("user_id", r.user_id).eq("key", key);
      if (done && done.length) continue;
    }
    const m = buildWeekly(r, W);
    if (!m) {
      if (onlyEmail) log.push("Nothing to send this week for that account yet (no news, page changes or top stories in the last 7 days).");
      continue;
    }
    try {
      await send(to, m.subject, m.html, m.unsub);
      if (!onlyEmail) await sb.from("email_log").insert({ user_id: r.user_id, key });
      sent++;
    } catch (e) {
      log.push(String(e));
    }
  }
  if (onlyEmail && !sent && !log.length) log.push("No account with that email has saved settings yet. Log in on the site and star a specialty first.");
  return { sent, errors: log, stories: W.news.length, changes: W.upd.length };
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  // One-click unsubscribe (from the link, or from the mail app's built-in unsubscribe button)
  const u = url.searchParams.get("u");
  if (u) {
    const t = UNSUB_MSG[url.searchParams.get("t") || ""] ? url.searchParams.get("t")! : "remind";
    const okU = /^[0-9a-f-]{36}$/i.test(u);
    // A plain GET (a click, or a mail scanner opening the link) changes nothing. It sends the member to the
    // site, which asks them to confirm and then POSTs back here. (Supabase shows HTML from functions on
    // *.supabase.co as plain text, so the confirmation has to live on the site.)
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    if (req.method !== "POST") return Response.redirect(okU ? `${SITE}/?unsub=${u}&t=${t}` : `${SITE}/#account/notifications`, 302);
    const ok = okU && (await unsubscribe(u, t));
    // Mail apps' one-click button (List-Unsubscribe-Post) and the site's confirm button both POST.
    return new Response(ok ? "ok" : "not found", { status: ok ? 200 : 404, headers: CORS });
  }
  // Sending: only the schedule (which knows the secret) can trigger it
  const secret = await cronSecret();
  if (!secret || !safeEq(req.headers.get("x-cron-secret") || "", secret)) return new Response("forbidden", { status: 403 });
  const body = await req.json().catch(() => ({}));
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json" } });
  try {
    if (body.preview_to) return json({ weekly: await runWeekly(String(body.preview_to)) });
    const out: Record<string, unknown> = { reminders: await runReminders() };
    if (body.job === "weekly" || isSundayToronto()) out.weekly = await runWeekly();
    return json(out);
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

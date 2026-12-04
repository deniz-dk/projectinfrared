// Project Infrared: daily reminder emails (Supabase Edge Function "notify").
// Runs once a day from a schedule. Sends, only to members who turned the switch on:
//  - CaRMS deadline reminders: 7 days before and the day before each deadline in their match year
//  - Interview reminders: the day before any interview date they entered in Residency prep
//  - The Sunday newsletter (on Sundays, Toronto time): news and page changes for each member's favorites,
//    top stories from across Canada, and site news for those who want it
// Also handles one-click unsubscribe links (GET ?u=<token>&t=remind|weekly|news).
// Test: POST {"preview_to":"you@example.com"} with the secret sends that account this week's newsletter now (not logged).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const SITE = "https://projectinfrared.org";
const FROM = "Project Infrared <noreply@projectinfrared.org>";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const RESEND = Deno.env.get("RESEND_API_KEY")!;
const CRON = Deno.env.get("CRON_SECRET")!;
const SELF = Deno.env.get("SUPABASE_URL")! + "/functions/v1/notify";

// Keep in step with PREP_TL in the site (prep.js). Dated steps only.
const TL: Record<string, { id: string; t: string; n: string; d: string }[]> = {
  "2027": [
    { id: "refs", t: "Reference letters due", n: "Referees submit in CaRMS Online by 9 p.m. ET.", d: "2026-11-25" },
    { id: "file", t: "File review opens", n: "Programs start reading applications.", d: "2026-11-26" },
    { id: "int", t: "National interview period starts", n: "Runs to February 7. Most interviews are virtual.", d: "2027-01-16" },
    { id: "rol", t: "Rank order lists due", n: "Check CaRMS Online for your exact deadline.", d: "2027-02-11" },
    { id: "match", t: "Match day", n: "Results in CaRMS Online at noon ET.", d: "2027-03-02" },
  ],
  "2028": [
    { id: "open", t: "Applications open", n: "CaRMS Online opens for the 2028 match.", d: "2027-09-08" },
    { id: "refs", t: "Reference letters due", n: "Referees submit in CaRMS Online by 9 p.m. ET.", d: "2027-11-24" },
    { id: "file", t: "File review opens", n: "Programs start reading applications.", d: "2027-11-25" },
  ],
};

const esc = (s: string) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const torontoToday = () => new Date(new Date().toLocaleString("en-US", { timeZone: "America/Toronto" }).split(",")[0]);
const daysUntil = (iso: string) => Math.round((new Date(iso + "T00:00:00").getTime() - torontoToday().getTime()) / 864e5);
const nice = (iso: string) => new Date(iso + "T12:00:00").toLocaleDateString("en-CA", { weekday: "long", month: "long", day: "numeric" });

function page(title: string, msg: string) {
  return new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="margin:0;background:#f4f4f5;font-family:Helvetica,Arial,sans-serif;color:#141416"><div style="max-width:460px;margin:60px auto;background:#fff;border:1px solid #dddde1;border-radius:16px;padding:28px"><p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#c8102e">Project Infrared</p><h1 style="margin:0 0 12px;font-size:24px">${title}</h1><p style="margin:0 0 20px;line-height:1.5;color:#3d4047">${msg}</p><a href="${SITE}/#account" style="display:inline-block;background:#c8102e;color:#fff;text-decoration:none;font-weight:700;padding:11px 18px;border-radius:10px">Email settings</a></div></body>`, { headers: { "content-type": "text/html; charset=utf-8" } });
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

// Consent: send nothing unless the member turned email on in Notifications, or ticked the box at sign-up.
const emailOk = (prep: any, meta: any) => {
  const e = prep && prep.notify ? prep.notify.email : undefined;
  return e === true || (e == null && !!meta && meta.email_ok === true);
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
const touches = (specs: string[], f: string) => specs.some((s) => s === f || baseOf(s) === f || s === baseOf(f));

// Infrared colours in layered cards: one big card per section, smaller cards for each story inside it.
// Light is the default; the <style> block switches to the dark ("night") palette when the reader's device
// is in dark mode. Classes carry the colours so dark mode can override them.
const C = {
  bg: "#fbeff1", card: "#ffffff", cardLine: "#f3d3d8", story: "#fff7f8", storyLine: "#f6dce0",
  upd: "#fde8eb", updLine: "#f4bfc7", btn: "#fde8eb",
  ink: "#1e0e12", mute: "#3d2429", dim: "#6b4a50", red: "#c8102e", link: "#b00d29",
};
const GRAD = "background-color:#c8102e;background-image:linear-gradient(125deg,#8e0b20 0%,#c8102e 50%,#ff4a5c 100%)";
const F = "font-family:Inter,'Public Sans',Helvetica,Arial,sans-serif";
const HEAD = "font-family:'Space Grotesk',Inter,Helvetica,Arial,sans-serif;font-weight:700";
// Topic pills: [label, light background, light text, dark background, dark text]
const KIND: Record<string, [string, string, string, string, string]> = {
  policy: ["Policy", "#fde1e5", "#9a0b24", "#4a1720", "#ffb3bb"],
  match: ["Match", "#fde1e5", "#9a0b24", "#4a1720", "#ffb3bb"],
  pay: ["Pay", "#e3f5ec", "#17643f", "#16382a", "#9be6c6"],
  business: ["Business & tax", "#e3f5ec", "#17643f", "#16382a", "#9be6c6"],
  jobs: ["Jobs", "#fff1d6", "#7a4b00", "#3f2e10", "#ffd88a"],
  opportunity: ["Opportunity", "#f2e3f7", "#6d1f86", "#3d1a4a", "#e9b8ff"],
  research: ["Research", "#ffe4d6", "#8e3a0b", "#4a2a14", "#ffc79a"],
  tech: ["Technology", "#e2ecff", "#1f3f99", "#1c2c4d", "#b8ccff"],
  politics: ["Politics", "#efe6ff", "#4b2a99", "#2e2150", "#cdb8ff"],
  trend: ["Trend", "#ffe0ef", "#8c1252", "#4a1734", "#ffb3d6"],
  news: ["News", "#f2e3f7", "#6d1f86", "#3d1a4a", "#e9b8ff"],
};
const kindOf = (k: string) => (KIND[k] ? k : "news");
const STYLE = `<style>
:root{color-scheme:light dark;supported-color-schemes:light dark}
body,.x-bg{background:${C.bg}!important}
a{color:${C.link}}
@media (prefers-color-scheme:dark){
  body,.x-bg{background:#12080a!important}
  .x-card{background:#1f1013!important;border-color:#3a1d22!important}
  .x-story{background:#2b161a!important;border-color:#2b161a!important}
  .x-upd{background:#3a121a!important;border-color:#7a1a2a!important}
  .x-btn2{background:#34191e!important}
  .x-ink{color:#fbf2f3!important}
  .x-mute{color:#e6d3d6!important}
  .x-dim{color:#cdb3b7!important}
  .x-line{border-color:#3f2227!important}
  .x-red{color:#ff7a88!important}
  .x-head{background-image:linear-gradient(125deg,#5e0715 0%,#a50e26 55%,#e8364a 100%)!important}
${Object.entries(KIND).map(([k, v]) => `  .x-k-${k}{background:${v[3]}!important;color:${v[4]}!important}`).join("\n")}
}
[data-ogsc] .x-card{background:#1f1013!important;border-color:#3a1d22!important}
[data-ogsc] .x-story{background:#2b161a!important}
[data-ogsc] .x-upd{background:#3a121a!important}
[data-ogsc] .x-ink{color:#fbf2f3!important}
[data-ogsc] .x-mute{color:#e6d3d6!important}
[data-ogsc] .x-dim{color:#cdb3b7!important}
.body{margin:0}
u + .body .gm-s{background:#000;mix-blend-mode:screen}
u + .body .gm-d{background:#000;mix-blend-mode:difference}
@media (max-width:480px){.x-pad{padding-left:14px!important;padding-right:14px!important}.x-in{padding-left:14px!important;padding-right:14px!important}.x-h1{font-size:26px!important}}
</style>`;

const sum1 = (t: string, n = 120) => (t.length > n ? t.slice(0, t.lastIndexOf(" ", n)).replace(/[,;:]$/, "") + "…" : t);
// Initials for the gradient tile shown when an article has no image of its own
function initials(src: string) {
  if (/project infrared/i.test(src)) return "iR";
  const first = src.split(/[\s/]+/)[0] || "";
  if (/^[A-Z0-9]{2,5}$/.test(first)) return first;
  const caps = src.split(/[\s/()-]+/).filter((w) => /^[A-Z]/.test(w)).map((w) => w[0]).join("");
  return (caps || src.slice(0, 2)).slice(0, 3).toUpperCase();
}
const pill = (k: string, text?: string) => {
  const v = KIND[kindOf(k)];
  return `<span class="x-k-${kindOf(k)}" style="display:inline-block;font-size:11px;font-weight:600;line-height:1;padding:4px 8px;border-radius:999px;background:${v[1]};color:${v[2]}">${esc(text || v[0])}</span>`;
};
const footRow = (source: string, href: string, label = "Read →", line = C.storyLine) =>
  `<tr><td colspan="2" class="x-line x-dim" style="padding-top:9px;border-top:1px solid ${line};font-size:12px;line-height:1.4;color:${C.dim}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="x-dim" style="font-size:12px;color:${C.dim}">Source: ${esc(source)}</td><td align="right" style="font-size:12px;white-space:nowrap"><a href="${href}" class="x-red" style="color:${C.link};font-weight:600;text-decoration:none">${label}</a></td></tr></table></td></tr>`;

// One story card. wide = show the article image as a strip on top (used for the lead story only).
function storyHtml(x: News, tag?: string, wide = false) {
  const url = esc(x.url);
  const meta = `${pill(x.kind)}<span class="x-dim" style="font-size:12px;color:${C.dim}">&nbsp; ${esc(shortDate(x.published))}${tag ? ` · ${esc(tag)}` : ""}</span>`;
  const text = `<p style="margin:0 0 6px">${meta}</p>
<a href="${url}" class="x-ink" style="display:block;font-size:16px;line-height:1.3;font-weight:600;color:${C.ink};text-decoration:none">${esc(x.title)}</a>
<p class="x-mute" style="margin:6px 0 10px;font-size:14px;line-height:1.5;color:${C.mute}">${esc(sum1(x.summary))}</p>`;
  if (wide && x.image) {
    return `<tr><td style="padding:0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="x-story" style="background:${C.story};border:1px solid ${C.storyLine};border-radius:14px;overflow:hidden">
<tr><td style="padding:0;line-height:0"><a href="${url}"><img src="${esc(x.image)}" width="520" alt="" style="display:block;width:100%;max-width:100%;height:132px;object-fit:cover;border:0;border-radius:14px 14px 0 0"></a></td></tr>
<tr><td style="padding:14px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td colspan="2">${text}</td></tr>${footRow(x.source, url)}</table></td></tr></table></td></tr>`;
  }
  const thumb = x.image
    ? `<a href="${url}"><img src="${esc(x.image)}" width="72" height="72" alt="" style="display:block;width:72px;height:72px;object-fit:cover;border-radius:10px;border:0"></a>`
    : `<table role="presentation" width="72" height="72" cellpadding="0" cellspacing="0"><tr><td align="center" valign="middle" style="width:72px;height:72px;border-radius:10px;${GRAD};font-size:13px;font-weight:700;color:#ffffff">${esc(initials(x.source))}</td></tr></table>`;
  return `<tr><td style="padding:0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="x-story" style="background:${C.story};border:1px solid ${C.storyLine};border-radius:14px">
<tr><td style="padding:14px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td valign="top">${text}</td><td width="72" valign="top" style="padding-left:14px">${thumb}</td></tr>${footRow(x.source, url)}</table></td></tr></table></td></tr>`;
}
// A page-change or site-news card: same shape as a story, tinted, with a red tag
function changesHtml(list: Upd[], label = "Page update", href = `${SITE}/#home`) {
  return list.map((c) => `<tr><td style="padding:0 0 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="x-upd" style="background:${C.upd};border:1px solid ${C.updLine};border-radius:14px">
<tr><td style="padding:14px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td colspan="2">
<p style="margin:0 0 6px"><span style="display:inline-block;font-size:11px;font-weight:600;line-height:1;padding:4px 8px;border-radius:999px;background:${C.red};color:#ffffff">${esc(label)}</span><span class="x-dim" style="font-size:12px;color:${C.dim}">&nbsp; ${esc(shortDate(c.day))}</span></p>
<p class="x-ink" style="margin:0;font-size:16px;line-height:1.3;font-weight:600;color:${C.ink}">${esc(c.title)}</p>
<p class="x-mute" style="margin:6px 0 10px;font-size:14px;line-height:1.5;color:${C.mute}">${esc(sum1(c.body, 170))}</p></td></tr>${footRow("Project Infrared", href, "See the page →", C.updLine)}</table></td></tr></table></td></tr>`).join("");
}
// One big section card: heading row, inner cards, and a button
function sectionCard(title: string, count: string, inner: string, btnHref?: string, btnText?: string) {
  const btn = btnHref ? `<tr><td class="x-btn2" align="center" style="background:${C.btn};border-radius:10px"><a href="${btnHref}" class="x-red" style="display:block;padding:11px 14px;font-size:13px;font-weight:600;color:${C.link};text-decoration:none">${btnText}</a></td></tr>` : "";
  return `<tr><td class="x-pad" style="padding:0 16px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="x-card" style="background:${C.card};border:1px solid ${C.cardLine};border-radius:20px">
<tr><td class="x-in" style="padding:20px 20px 18px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="padding:0 0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td class="x-ink" style="${HEAD};font-size:20px;line-height:1.2;color:${C.ink}">${esc(title)}</td>${count ? `<td align="right" valign="bottom" class="x-dim" style="font-size:12px;color:${C.dim};white-space:nowrap;padding-left:8px">${esc(count)}</td>` : ""}</tr></table></td></tr>
${inner}${btn}</table></td></tr></table></td></tr>`;
}
const smallCard = (inner: string) => `<tr><td class="x-pad" style="padding:0 16px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="x-card" style="background:${C.card};border:1px solid ${C.cardLine};border-radius:16px"><tr><td style="padding:16px 18px;font-size:14px;line-height:1.5">${inner}</td></tr></table></td></tr>`;

function weeklyHtml(o: { name: string; dateLine: string; summary: string; favBlocks: string; top: News[]; site: Upd[]; deadline: string; noFavs: boolean; unsub: string }) {
  const hi = (s: string) => `<span class="gm-s" style="display:block"><span class="gm-d" style="display:block">${s}</span></span>`;
  const leadIdx = o.top.findIndex((x) => !!x.image);
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark">${STYLE}</head>
<body class="x-bg body" style="margin:0;padding:0;background:${C.bg}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="x-bg" style="background:${C.bg};padding:20px 0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;${F};color:${C.ink}">
<tr><td class="x-pad" style="padding:0 16px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="x-head" style="${GRAD};border-radius:20px"><tr><td style="padding:24px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td><table role="presentation" cellpadding="0" cellspacing="0"><tr><td><img src="${SITE}/icon-192.png" width="30" height="30" alt="" style="display:block;border:0;border-radius:8px"></td><td style="padding-left:10px;font-size:13px;font-weight:600;color:#ffffff">${hi("Project Infrared")}</td></tr></table></td><td align="right" style="font-size:12px;color:#ffe3e6">${hi(esc(o.dateLine))}</td></tr></table>
<h1 class="x-h1" style="margin:16px 0 8px;${HEAD};font-size:30px;line-height:1.1;color:#ffffff">${hi(o.name ? `${esc(o.name)}, here’s your week` : "Your week in Canadian medicine")}</h1>
<p style="margin:0;font-size:14px;line-height:1.5;color:#ffecee">${hi(esc(o.summary))}</p></td></tr></table></td></tr>
${o.deadline ? smallCard(`<p class="x-red" style="margin:0 0 2px;font-size:12px;font-weight:600;color:${C.link}">CaRMS deadline</p><p class="x-ink" style="margin:0 0 10px;font-size:15px;color:${C.ink}">${o.deadline}</p><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:10px;background:${C.red}"><a href="${SITE}/#account/residency" style="display:inline-block;padding:10px 14px;font-size:13px;font-weight:600;color:#ffffff;text-decoration:none">Residency prep</a></td></tr></table>`) : ""}
${o.noFavs ? smallCard(`<b class="x-ink" style="color:${C.ink}">Make this newsletter yours.</b> <span class="x-mute" style="color:${C.mute}">Star the specialties you follow and each Sunday you’ll get their news and page changes here.</span> <a href="${SITE}/#home" class="x-red" style="color:${C.link};font-weight:600;text-decoration:none">Browse specialties →</a>`) : ""}
${o.favBlocks}
${o.top.length ? sectionCard("Across Canada", "For everyone", o.top.map((x, i) => storyHtml(x, x.specs.length ? short(x.specs[0]) : "", i === leadIdx)).join(""), `${SITE}/#account/news`, "All this week’s stories in My News") : ""}
${o.site.length ? sectionCard("On Project Infrared", "", changesHtml(o.site, "Site news", SITE)) : ""}
<tr><td class="x-pad" style="padding:4px 24px 8px" align="center"><p class="x-dim" style="margin:0;font-size:12px;line-height:1.6;color:${C.dim}">You’re getting this because the Sunday newsletter is on in your Project Infrared settings. Summaries are ours; each card links to its source.<br><a href="${o.unsub}" class="x-dim" style="color:${C.dim}">Unsubscribe from the newsletter</a> · <a href="${o.unsub.replace("t=weekly", "t=all")}" class="x-dim" style="color:${C.dim}">Stop all emails</a> · <a href="${SITE}/#account/notifications" class="x-dim" style="color:${C.dim}">Email settings</a><br>Project Infrared · London, Ontario, Canada</p></td></tr>
</table></td></tr></table></body></html>`;
}

type Row = { user_id: string; prep: any; email_token: string; shortlist: string[]; username: string | null };
function buildWeekly(r: Row, W: { news: News[]; upd: Upd[] }) {
  const P = r.prep || {}, N = P.notify || {};
  // The member's newsletter choices (Notifications tab): empty lists mean everything
  const wantT: string[] = Array.isArray(N.topics) ? N.topics : [];
  const wantS: string[] = Array.isArray(N.specs) ? N.specs : [];
  const okKind = (k: string) => !wantT.length || wantT.includes(k);
  const allFavs = (Array.isArray(r.shortlist) ? r.shortlist : []).filter((k) => !Object.keys(NAMES).length || NAMES[k]);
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
  const dateLine = new Date().toLocaleDateString("en-CA", { timeZone: "America/Toronto", weekday: "long", month: "long", day: "numeric", year: "numeric" });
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
    const ok = /^[0-9a-f-]{36}$/i.test(u) && (await unsubscribe(u, t));
    if (req.method === "POST") return new Response(ok ? "ok" : "not found", { status: ok ? 200 : 404 });
    return ok ? page("You’re unsubscribed", UNSUB_MSG[t][1] + " You can turn it back on any time in your settings.") : page("Link not recognised", "This unsubscribe link didn’t match an account. You can change your emails in your settings.");
  }
  // Sending: only the schedule (which knows the secret) can trigger it
  if (req.headers.get("x-cron-secret") !== CRON) return new Response("forbidden", { status: 403 });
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

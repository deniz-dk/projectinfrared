/* Project Infrared: admin panel (Profile → Admin). Shown only to accounts in public.admins;
   every number comes from admin_* database functions that refuse anyone else. */
const ADM = { view: "overview", days: 30, cache: {}, at: {}, uq: "", usort: ["created_at", -1], uid: null, vid: null, dq: "", dmin: 0, df: "all", dsort: ["days", -1], fb: "open", pq: "", feed: "", liveTimer: null };
const admE = (t) => (t == null ? "" : acctEsc(t));
const admN = (n) => (n == null || isNaN(n) ? "–" : Number(n).toLocaleString("en-CA"));
const admPct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
const admTZ = { timeZone: "America/Toronto" };
const admDate = (d) => (d ? new Date(d).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric", ...admTZ }) : "–");
const admTime = (d) => (d ? new Date(d).toLocaleString("en-CA", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", ...admTZ }) : "–");
function admAgo(d) {
  if (!d) return "never";
  const s = (Date.now() - new Date(d)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + " min ago";
  if (s < 86400) return Math.floor(s / 3600) + " h ago";
  if (s < 86400 * 30) return Math.floor(s / 86400) + " d ago";
  return admDate(d);
}
const admSecs = (s) => (s == null ? "–" : s < 60 ? Math.round(s) + "s" : Math.floor(s / 60) + "m " + String(Math.round(s % 60)).padStart(2, "0") + "s");

// Page addresses to readable names
function admPage(h) {
  const id = String(h || "#home").replace(/^#/, "").split("/")[0] || "home";
  const fixed = { home: "Home", account: "Profile", quiz: "Specialty quiz", tiers: "Tier list", privacy: "Privacy policy", terms: "Terms of use", vs: "Compare" };
  if (fixed[id]) return fixed[id];
  if (id.startsWith("res-")) { const L = slLabel(id.slice(4)); return L ? L.name + " · Residency" : id; }
  if (id.startsWith("vs-")) return "Compare: " + id.slice(3).split("-").map((k) => (slLabel(k) || { name: k }).name).join(" vs ");
  if (id.startsWith("cmp-")) return "Comparison: " + id.slice(4);
  const L = slLabel(id);
  if (L) return L.name + (L.parent ? " · " + L.parent : "");
  if (typeof GUIDES !== "undefined" && GUIDES[id]) return GUIDES[id].title || id;
  return id;
}
function admSpecOf(h) {
  const id = String(h || "").replace(/^#/, "").split("/")[0];
  const m = /^(?:res-)?([a-z]+)$/.exec(id) || /^sub-([a-z]+)-\d+$/.exec(id);
  return m && S.find((x) => x.id === m[1]) ? m[1] : null;
}
const admKeyName = (k) => { const L = slLabel(k); return L ? L.name + (L.parent ? " · " + L.parent : "") : k; };
const admLink = (h, txt) => `<a href="${admE(h && h[0] === "#" ? h : "#" + h)}">${admE(txt || admPage(h))}</a>`;
const admWho = (u) => (u ? admE(u.username || (u.email || "").split("@")[0]) : "");

async function admRpc(fn, args, key, maxAge) {
  key = key || fn + JSON.stringify(args || {});
  if (ADM.cache[key] && Date.now() - (ADM.at[key] || 0) < (maxAge == null ? 60000 : maxAge)) return ADM.cache[key];
  const { data, error } = await Acct.sb.rpc(fn, args || {});
  if (error) throw error;
  ADM.cache[key] = data;
  ADM.at[key] = Date.now();
  return data;
}

/* ---------- small charts (inline SVG and bars) ---------- */
function admBars(rows, opt) {
  opt = opt || {};
  if (!rows || !rows.length) return `<p class="admnone">${opt.empty || "Nothing yet."}</p>`;
  const max = Math.max(...rows.map((r) => r[1] || 0), 1);
  return `<ol class="admbars">${rows
    .map((r) => `<li><span class="admbl">${r[0]}</span><span class="admbv">${admN(r[1])}${r[2] ? `<small>${r[2]}</small>` : ""}</span><i style="width:${Math.max(2, (100 * (r[1] || 0)) / max)}%"></i></li>`)
    .join("")}</ol>`;
}
function admDaily(daily, keys) {
  if (!daily || !daily.length) return "";
  const W = 760, H = 190, P = 26, n = daily.length, bw = (W - P * 2) / n;
  const maxV = Math.max(1, ...daily.map((d) => d[keys[0]] || 0));
  const maxL = Math.max(1, ...daily.map((d) => d[keys[1]] || 0));
  const y = (v, m) => H - P - ((H - P * 2) * v) / m;
  const bars = daily
    .map((d, i) => `<rect x="${(P + i * bw + bw * 0.15).toFixed(1)}" y="${y(d[keys[0]] || 0, maxV).toFixed(1)}" width="${Math.max(1, bw * 0.7).toFixed(1)}" height="${(H - P - y(d[keys[0]] || 0, maxV)).toFixed(1)}" class="admbar"><title>${admDate(d.d + "T12:00:00")}: ${d.views} views, ${d.visitors} visitors, ${d.signups} sign-ups</title></rect>`)
    .join("");
  const line = daily.map((d, i) => `${(P + i * bw + bw / 2).toFixed(1)},${y(d[keys[1]] || 0, maxL).toFixed(1)}`).join(" ");
  const sign = daily
    .map((d, i) => (d.signups ? `<circle cx="${(P + i * bw + bw / 2).toFixed(1)}" cy="${(H - P + 9).toFixed(1)}" r="${Math.min(7, 2.5 + d.signups)}" class="admsign"><title>${d.signups} sign-up${d.signups > 1 ? "s" : ""} on ${admDate(d.d + "T12:00:00")}</title></circle>` : ""))
    .join("");
  const step = Math.ceil(n / 8);
  const labels = daily
    .map((d, i) => (i % step === 0 || (i === n - 1 && (n - 1) % step >= step / 2) ? `<text x="${(P + i * bw + bw / 2).toFixed(1)}" y="${H - 2}" class="admax">${new Date(d.d + "T12:00:00").toLocaleDateString("en-CA", { month: "short", day: "numeric" })}</text>` : ""))
    .join("");
  return `<svg viewBox="0 0 ${W} ${H + 6}" class="admchart" role="img" aria-label="Views and visitors per day">
    <text x="${P}" y="12" class="admax admaxl">${admN(maxV)} views</text>${bars}<polyline points="${line}" class="admline"/>${sign}${labels}</svg>
    <p class="admlegend"><span class="admlg-b"></span>Page views <span class="admlg-l"></span>Visitors <span class="admlg-s"></span>Sign-ups</p>`;
}
function admHeat(hours) {
  const g = {};
  let max = 1;
  (hours || []).forEach(([d, h, n]) => { g[d + "-" + h] = n; max = Math.max(max, n); });
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  let html = `<div class="admheat"><span></span>${Array.from({ length: 24 }, (_, h) => `<b>${h % 6 === 0 ? (h === 0 ? "12a" : h === 12 ? "12p" : h < 12 ? h + "a" : h - 12 + "p") : ""}</b>`).join("")}`;
  days.forEach((nm, i) => {
    html += `<b>${nm}</b>` + Array.from({ length: 24 }, (_, h) => { const n = g[i + 1 + "-" + h] || 0; return `<i style="--a:${n ? 0.15 + (0.85 * n) / max : 0}" title="${nm} ${h}:00 · ${n} views"></i>`; }).join("");
  });
  return html + `</div><p class="admhint">Toronto time. Darker means more page views.</p>`;
}
const admDelta = (a, b) => {
  if (b == null || a == null) return "";
  if (!b) return a ? `<em class="up">new</em>` : "";
  const p = Math.round((100 * (a - b)) / b);
  return `<em class="${p >= 0 ? "up" : "down"}">${p >= 0 ? "▲" : "▼"} ${Math.abs(p)}%</em>`;
};
const admKpi = (label, val, sub, delta) => `<div class="admkpi"><span>${label}</span><b>${val}</b>${delta || ""}${sub ? `<small>${sub}</small>` : ""}</div>`;
const admCard = (title, body, cls) => `<section class="admcard${cls ? " " + cls : ""}"><h3>${title}</h3>${body}</section>`;

/* ---------- shell ---------- */
function adminTab() {
  return `<section class="adm" data-adm><p class="admnone">Loading the admin panel…</p></section>`;
}
const ADM_VIEWS = [["overview", "Overview"], ["live", "Live"], ["users", "Users"], ["devices", "Devices"], ["pages", "Pages"], ["feedback", "Feedback"], ["email", "Email and news"]];
function adminMount() {
  const box = document.querySelector("#main .hubpanel [data-adm]");
  if (!box || !Acct.admin) return;
  clearInterval(ADM.liveTimer);
  const fbOpen = ADM.cache.admin_feedback ? ADM.cache.admin_feedback.filter((f) => f.status === "new").length : 0;
  box.innerHTML = `<div class="admbar0">
      <nav class="admnav" aria-label="Admin sections">${ADM_VIEWS.map(([k, t]) => `<button type="button" data-admv="${k}" aria-pressed="${ADM.view === k}">${t}${k === "feedback" && fbOpen ? ` <span class="admdot">${fbOpen}</span>` : ""}</button>`).join("")}</nav>
      <div class="admtools">${["overview", "pages"].includes(ADM.view) ? `<select data-admdays aria-label="Date range">${[[1, "Today and yesterday"], [7, "Last 7 days"], [30, "Last 30 days"], [90, "Last 90 days"], [365, "Last year"]].map(([d, t]) => `<option value="${d}"${ADM.days === d ? " selected" : ""}>${t}</option>`).join("")}</select>` : ""}
      <button type="button" class="admbtn" data-admrefresh>Refresh</button></div></div>
    <div class="admbody"><p class="admnone">Loading…</p></div>`;
  box.querySelectorAll("[data-admv]").forEach((b) => (b.onclick = () => { ADM.view = b.dataset.admv; ADM.uid = null; ADM.vid = null; adminMount(); }));
  const ds = box.querySelector("[data-admdays]");
  if (ds) ds.onchange = () => { ADM.days = +ds.value; adminMount(); };
  box.querySelector("[data-admrefresh]").onclick = () => { ADM.cache = {}; ADM.at = {}; adminMount(); };
  const body = box.querySelector(".admbody");
  const views = { overview: admOverview, live: admLive, users: admUsers, devices: admDevices, pages: admPages, feedback: admFeedback, email: admEmail };
  views[ADM.view](body).catch((e) => (body.innerHTML = `<p class="admerr">Couldn’t load this: ${admE(e.message || e)}</p>`));
}

/* ---------- Overview ---------- */
async function admOverview(el) {
  const o = await admRpc("admin_overview", { p_days: ADM.days });
  const k = o.kpi || {};
  const pages = o.pages || [];
  // Roll pages up to specialties (main page, residency view and subspecialty pages)
  const spec = {};
  pages.forEach((p) => { const s = admSpecOf(p.page); if (s) { spec[s] = spec[s] || [0, 0]; spec[s][0] += p.views; spec[s][1] += p.visitors; } });
  const specRows = Object.entries(spec).sort((a, b) => b[1][0] - a[1][0]).slice(0, 15).map(([s, v]) => [admLink("#" + s, (slLabel(s) || {}).name), v[0]]);
  const pageRows = pages.slice(0, 15).map((p) => [admLink(p.page), p.views, `${admN(p.visitors)} people · ${admSecs(p.secs)}`]);
  const dev = o.devices || {};
  const devTotal = Object.values(dev).reduce((a, b) => a + b, 0);
  const objRows = (ob) => Object.entries(ob || {}).sort((a, b) => b[1] - a[1]).map(([a, b]) => [admE(a), b]);
  const act = o.actions || {};
  const actNames = { save: "Saved to favorites", unsave: "Removed from favorites", share: "Copied a share link", note: "Opened notes", print: "Printed a page", report: "Opened “report a problem”", feedback: "Sent feedback", search: "Searched", outbound: "Clicked a source link", quiz: "Finished the quiz", signup: "Started a sign-up", login: "Logged in", logout: "Logged out", compare: "Compared" };
  // Insights computed from the numbers
  const tips = [];
  const names = S.flatMap((s) => [s.name, ...(s.subs || []).map((x) => x.name)]).map((x) => x.toLowerCase());
  const gaps = (o.searches || []).filter((s) => s.label && s.label.length > 2 && !names.some((n) => n.includes(s.label) || s.label.split(/\s+/).every((w) => n.includes(w))));
  if (gaps.length) tips.push(`<b>Searches with no matching page:</b> ${gaps.slice(0, 8).map((g) => `“${admE(g.label)}” (${g.n})`).join(", ")}. People are looking for these and not finding a page.`);
  const top = Object.entries(spec).sort((a, b) => b[1][0] - a[1][0])[0];
  if (top) tips.push(`<b>Most-read specialty:</b> ${admE((slLabel(top[0]) || {}).name)}, with ${admN(top[1][0])} views from ${admN(top[1][1])} people.`);
  const fav = (o.favorites || [])[0];
  if (fav) tips.push(`<b>Most-favorited:</b> ${admE(admKeyName(fav.k))}, saved by ${admN(fav.n)} member${fav.n > 1 ? "s" : ""}.`);
  const sticky = pages.filter((p) => p.views >= 5 && p.secs).sort((a, b) => b.secs - a.secs)[0];
  if (sticky) tips.push(`<b>Longest reads:</b> ${admLink(sticky.page)} holds people for ${admSecs(sticky.secs)} on average.`);
  const quick = pages.filter((p) => p.views >= 10 && p.secs && p.secs < 12).slice(0, 3);
  if (quick.length) tips.push(`<b>Quick exits:</b> ${quick.map((p) => admLink(p.page)).join(", ")} average under 12 seconds a view, so check they answer what people come for.`);
  if (k.views && devTotal) tips.push(`<b>Phones:</b> ${admPct(dev.phone || 0, devTotal)}% of visitors are on a phone, so check the mobile layout of popular pages first.`);
  if (k.feedback_open) tips.push(`<b>Feedback waiting:</b> ${k.feedback_open} report${k.feedback_open > 1 ? "s need" : " needs"} a reply in the Feedback section.`);
  const d = o.days;
  el.innerHTML = `
    ${!k.views ? `<p class="admwarn">Visit counting started on November 27, 2026, so traffic numbers build up from there. Member numbers (accounts, favorites, newsletter) already include everyone.</p>` : ""}
    <div class="admkpis">
      ${admKpi("Visitors", admN(k.visitors), `${admN(k.visitors_today)} today`, admDelta(k.visitors, k.visitors_prev))}
      ${admKpi("Page views", admN(k.views), `${admN(k.views_today)} today`, admDelta(k.views, k.views_prev))}
      ${admKpi("Visits", admN(k.sessions), `${k.pps || "–"} pages per visit`)}
      ${admKpi("Time on a page", admSecs(k.secs), `${k.bounce == null ? "–" : k.bounce + "%"} leave after one page`)}
      ${admKpi("Returning visitors", k.returning == null ? "–" : k.returning + "%", "seen before this period")}
      ${admKpi("Online now", admN(k.live), "in the last 5 minutes")}
      ${admKpi("Members", admN(k.users), `${admN(k.users_new)} new in ${d === 1 ? "2 days" : d + " days"}`, admDelta(k.users_new, k.users_new_prev))}
      ${admKpi("Active members", admN(k.members_active), `${admN(k.signins_7)} signed in this week`)}
      ${admKpi("Newsletter", admN(k.newsletter), `${admPct(k.newsletter, k.users)}% of members`)}
      ${admKpi("CaRMS prep on", admN(k.carms), `${admN(k.quiz)} took the quiz`)}
      ${admKpi("Feedback to answer", admN(k.feedback_open), `<a href="#account/admin" data-admgo="feedback">Open feedback</a>`)}
      ${admKpi("Emails sent", admN(k.emails), "in this period")}
    </div>
    ${tips.length ? admCard("What stands out", `<ul class="admtips">${tips.map((t) => `<li>${t}</li>`).join("")}</ul>`, "wide") : ""}
    ${admCard("Traffic by day", admDaily(o.daily, ["views", "visitors"]), "wide")}
    <div class="admgrid">
      ${admCard("Top specialties", admBars(specRows, { empty: "No specialty views yet." }))}
      ${admCard("Top pages", admBars(pageRows) + `<p class="admhint"><a href="#account/admin" data-admgo="pages">All pages →</a></p>`)}
      ${admCard("Tabs people open", admBars((o.tabs || []).slice(0, 12).map((t) => [admE(t.label), t.n])))}
      ${admCard("Where visits start", admBars((o.entries || []).slice(0, 12).map((t) => [admLink(t.page), t.n])))}
      ${admCard("Where visitors come from", admBars((o.referrers || []).slice(0, 12).map((t) => [admE(t.ref.replace(/^utm:/, "campaign: ")), t.n])) + ((o.signup_refs || []).length ? `<h4>Where new members came from</h4>${admBars(o.signup_refs.map((t) => [admE(t.ref), t.n]))}` : ""))}
      ${admCard("What people search for", admBars((o.searches || []).slice(0, 15).map((t) => [admE(t.label), t.n, `${t.people} ${t.people > 1 ? "people" : "person"}`]), { empty: "No searches yet." }))}
      ${admCard("What people do", admBars(Object.entries(act).sort((a, b) => b[1] - a[1]).map(([a, b]) => [admE(actNames[a] || a), b]), { empty: "No actions yet." }))}
      ${admCard("Source links clicked", admBars((o.outbound || []).slice(0, 12).map((t) => [admE(t.label), t.n]), { empty: "No outbound clicks yet." }))}
      ${admCard("Devices", admBars(objRows(dev)) + `<h4>Browsers</h4>${admBars(objRows(o.browsers))}<h4>Systems</h4>${admBars(objRows(o.oses))}`)}
      ${admCard("Time zones", admBars((o.tzs || []).map((t) => [admE(t.k.replace(/_/g, " ")), t.n])) + `<p class="admhint">A rough guide to where visitors are; no location is collected.</p><h4>Languages</h4>${admBars((o.langs || []).map((t) => [admE(t.k), t.n]))}`)}
      ${admCard("When people visit", admHeat(o.hours), "wide")}
      ${admCard("Members’ favorites (all time)", admBars((o.favorites || []).slice(0, 15).map((t) => [admLink(t.k.startsWith("sub-") ? t.k : t.k, admKeyName(t.k)), t.n])))}
      ${admCard("Top picks and quiz matches", `<h4>Members’ top picks</h4>${admBars((o.picks || []).slice(0, 10).map((t) => [admE(admKeyName(t.k)), t.n]), { empty: "No top picks yet." })}<h4>Top quiz match</h4>${admBars((o.quiz_top || []).map((t) => [admE(admKeyName(t.k)), t.n]), { empty: "No quiz results yet." })}`)}
      ${admCard("Newsletter topics", admBars((o.topics || []).map((t) => [admE(t.k), t.n]), { empty: "No topic choices yet." }))}
      ${admCard("Newest members", `<ul class="admlist">${(o.new_users || []).map((u) => `<li><button type="button" class="admlinkbtn" data-admuser="${u.id}">${admWho(u)}</button><small>${admE(u.email)} · ${admAgo(u.created_at)}</small></li>`).join("")}</ul>`)}
    </div>`;
  admWire(el);
}
function admWire(el) {
  el.querySelectorAll("[data-admgo]").forEach((a) => (a.onclick = (e) => { e.preventDefault(); ADM.view = a.dataset.admgo; adminMount(); }));
  el.querySelectorAll("[data-admuser]").forEach((b) => (b.onclick = () => { ADM.view = "users"; ADM.uid = b.dataset.admuser; adminMount(); }));
  el.querySelectorAll("[data-admvid]").forEach((b) => (b.onclick = () => { ADM.view = "devices"; ADM.vid = b.dataset.admvid; adminMount(); }));
}

/* ---------- Live ---------- */
async function admLive(el) {
  const draw = async () => {
    if (!document.body.contains(el)) return clearInterval(ADM.liveTimer);
    const [live, feed] = await Promise.all([admRpc("admin_live", {}, "live", 0), admRpc("admin_feed", { p_limit: 150, p_kind: ADM.feed || null }, "feed" + ADM.feed, 0)]);
    const now = live.filter((v) => Date.now() - new Date(v.last) < 5 * 60000);
    const kinds = ["", "view", "tab", "search", "save", "unsave", "share", "note", "print", "report", "outbound", "quiz", "signup", "login", "logout", "feedback"];
    const desc = (e) => ({ view: "viewed", tab: "opened tab", search: "searched", save: "saved", unsave: "removed", share: "copied link on", note: "opened notes on", print: "printed", report: "opened report on", outbound: "clicked", quiz: "finished the quiz:", signup: "started a sign-up", login: "logged in", logout: "logged out", feedback: "sent feedback" })[e.kind] || e.kind;
    const what = (e) => e.kind === "save" || e.kind === "unsave" || e.kind === "quiz" ? admE(admKeyName(e.label)) : e.kind === "view" ? admLink(e.page) + (e.label ? ` <small>/${admE(e.label)}</small>` : "") : e.kind === "tab" ? `${admE(e.label)} <small>on ${admE(admPage(e.page))}</small>` : e.label ? admE(e.label) + (["share", "note", "print", "report"].includes(e.kind) ? "" : "") : ["share", "note", "print", "report"].includes(e.kind) ? admLink(e.page) : "";
    el.innerHTML = `<div class="admkpis small">${admKpi("Online now", admN(now.length), "active in the last 5 minutes")}${admKpi("Last 30 minutes", admN(live.length), "visitors")}${admKpi("Pages in 30 minutes", admN(live.reduce((a, v) => a + v.views, 0)), "views")}</div>
      ${admCard("Who’s on the site", live.length ? `<div class="admscroll"><table class="admtable admlive"><thead><tr><th>Visitor</th><th>Now on</th><th>Views</th><th>Device</th><th>Came from</th><th>Last seen</th></tr></thead><tbody>${live
        .map((v) => `<tr class="${Date.now() - new Date(v.last) < 5 * 60000 ? "on" : ""}"><td>${v.user_id ? `<button type="button" class="admlinkbtn" data-admuser="${v.user_id}">${admE((v.email || "").split("@")[0])}</button>` : `<button type="button" class="admlinkbtn admanon" data-admvid="${admE(v.vid)}">Visitor ${admE(v.vid.slice(0, 5))}</button>`}</td><td>${v.page ? admLink(v.page) : "–"}</td><td>${v.views}</td><td>${admE(v.device || "")}<small>${admE((v.tz || "").replace(/_/g, " "))}</small></td><td>${admE(v.ref || "direct")}</td><td>${admAgo(v.last)}</td></tr>`)
        .join("")}</tbody></table></div>` : `<p class="admnone">Nobody in the last 30 minutes.</p>`, "wide")}
      ${admCard("Activity feed", `<div class="admfilters">${kinds.map((x) => `<button type="button" data-admfeed="${x}" aria-pressed="${ADM.feed === x}">${x || "Everything"}</button>`).join("")}</div>
        <ol class="admfeed">${feed.map((e) => `<li><time>${admTime(e.at)}</time><span>${e.email ? `<button type="button" class="admlinkbtn" data-admuser="${e.user_id}">${admE(e.email.split("@")[0])}</button>` : `<button type="button" class="admlinkbtn admanon" data-admvid="${admE(e.vid)}">Visitor ${admE(e.vid.slice(0, 5))}</button>`} ${desc(e)} ${what(e)}${e.ref ? ` <small>from ${admE(e.ref)}</small>` : ""}</span><small>${admE(e.device || "")}</small></li>`).join("") || `<li class="admnone">Nothing yet.</li>`}</ol>`, "wide")}
      <p class="admhint">Updates every 15 seconds while this section is open.</p>`;
    el.querySelectorAll("[data-admfeed]").forEach((b) => (b.onclick = () => { ADM.feed = b.dataset.admfeed; draw(); }));
    admWire(el);
  };
  await draw();
  ADM.liveTimer = setInterval(() => draw().catch(() => {}), 15000);
}

/* ---------- Users ---------- */
async function admUsers(el) {
  if (ADM.uid) return admUser(el, ADM.uid);
  const users = await admRpc("admin_users");
  const q = ADM.uq.toLowerCase();
  const [col, dir] = ADM.usort;
  const rows = users
    .filter((u) => !q || (u.email || "").toLowerCase().includes(q) || (u.username || "").toLowerCase().includes(q))
    .sort((a, b) => { const x = a[col], y = b[col]; return (x == null) - (y == null) || (x > y ? 1 : x < y ? -1 : 0) * dir; });
  const th = (c, t) => `<th><button type="button" data-admsort="${c}" class="${col === c ? "on" : ""}">${t}${col === c ? (dir > 0 ? " ▲" : " ▼") : ""}</button></th>`;
  const yes = (v) => (v ? `<span class="admyes">●</span>` : `<span class="admno">–</span>`);
  const nl = users.filter((u) => u.newsletter).length;
  const wk = users.filter((u) => Date.now() - new Date(u.created_at) < 7 * 864e5).length;
  el.innerHTML = `<div class="admkpis small">${admKpi("Members", admN(users.length), `${wk} joined this week`)}${admKpi("Newsletter", admN(nl), admPct(nl, users.length) + "%")}${admKpi("Seen in 30 days", admN(users.filter((u) => u.views30).length), "members with page views")}${admKpi("With favorites", admN(users.filter((u) => u.favs).length), `${admN(users.reduce((a, u) => a + u.favs, 0))} saved in total`)}</div>
    <div class="admrow"><input type="search" class="admsearch" data-admuq placeholder="Search by email or name" value="${admE(ADM.uq)}"><button type="button" class="admbtn" data-admcsv>Download CSV</button></div>
    <div class="admscroll"><table class="admtable admusers"><thead><tr>${th("email", "Member")}${th("created_at", "Joined")}${th("last_seen", "Last seen")}${th("views30", "Views (30 d)")}${th("sessions", "Visits")}${th("favs", "Favorites")}${th("notes", "Notes")}${th("newsletter", "Newsletter")}${th("carms", "CaRMS prep")}${th("feedback", "Feedback")}</tr></thead>
    <tbody>${rows
      .map((u) => `<tr data-admuser="${u.id}" tabindex="0"><td><b>${admWho(u)}</b>${u.admin ? ` <span class="admtag">admin</span>` : ""}<small>${admE(u.email)}${u.confirmed ? "" : " · unconfirmed"}</small></td><td>${admDate(u.created_at)}</td><td>${u.last_seen ? admAgo(u.last_seen) : `<small>signed in ${admAgo(u.last_sign_in_at)}</small>`}</td><td>${admN(u.views30)}<small>${admN(u.views)} total</small></td><td>${admN(u.sessions)}</td><td>${u.favs}</td><td>${u.notes}</td><td>${yes(u.newsletter)}</td><td>${yes(u.carms)}</td><td>${u.feedback || ""}</td></tr>`)
      .join("")}</tbody></table></div>
    <p class="admhint">Page views count from November 27, 2026. “Last seen” falls back to the last sign-in for members who haven’t visited since.</p>`;
  const s = el.querySelector("[data-admuq]");
  s.oninput = () => { ADM.uq = s.value; const pos = s.selectionStart; admUsers(el).then(() => { const n = el.querySelector("[data-admuq]"); n.focus(); n.setSelectionRange(pos, pos); }); };
  el.querySelectorAll("[data-admsort]").forEach((b) => (b.onclick = () => { const c = b.dataset.admsort; ADM.usort = [c, ADM.usort[0] === c ? -ADM.usort[1] : c === "email" ? 1 : -1]; admUsers(el); }));
  el.querySelectorAll("tr[data-admuser]").forEach((r) => (r.onclick = r.onkeydown = (e) => { if (e.type === "keydown" && e.key !== "Enter") return; ADM.uid = r.dataset.admuser; admUsers(el); }));
  el.querySelector("[data-admcsv]").onclick = () => {
    const cols = ["email", "username", "created_at", "last_sign_in_at", "last_seen", "views", "views30", "sessions", "favs", "notes", "picks", "quiz", "newsletter", "carms", "feedback"];
    const csv = [cols.join(",")].concat(rows.map((u) => cols.map((c) => `"${String(u[c] == null ? "" : u[c]).replace(/"/g, '""')}"`).join(","))).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = "project-infrared-members.csv";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => (URL.revokeObjectURL(a.href), a.remove()), 500);
  };
}
/* Visit timeline, shared by the member and device pages */
function admVisits(ev) {
  // Group the timeline into visits
  const visits = [];
  ev.slice().reverse().forEach((e) => {
    let v = visits[visits.length - 1];
    if (!v || v.sid !== e.sid) { v = { sid: e.sid, start: e.at, end: e.at, items: [], device: e.device, browser: e.browser, os: e.os, ref: null, secs: 0 }; visits.push(v); }
    v.end = e.at;
    if (e.ref && !v.ref) v.ref = e.ref;
    if (e.kind === "time") v.secs += e.secs || 0;
    else v.items.push(e);
  });
  visits.reverse();
  return visits;
}
function admVisitList(visits) {
  const item = (e) => {
    const t = `<time>${new Date(e.at).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit", ...admTZ })}</time>`;
    if (e.kind === "view") return `<li>${t}${admLink(e.page)}${e.label ? ` <small>/${admE(e.label)}</small>` : ""}</li>`;
    if (e.kind === "tab") return `<li class="sub">${t}tab: ${admE(e.label)}</li>`;
    if (e.kind === "save" || e.kind === "unsave") return `<li class="act">${t}${e.kind === "save" ? "★ saved" : "removed"} ${admE(admKeyName(e.label))}</li>`;
    if (e.kind === "search") return `<li class="act">${t}searched “${admE(e.label)}”</li>`;
    if (e.kind === "outbound") return `<li class="sub">${t}opened ${admE(e.label)}</li>`;
    return `<li class="act">${t}${admE(e.kind)}${e.label ? ": " + admE(e.kind === "quiz" ? admKeyName(e.label) : e.label) : ""}</li>`;
  };
  return visits.length ? visits.slice(0, 40).map((v) => `<details class="admvisit"${visits.indexOf(v) < 2 ? " open" : ""}><summary><b>${admTime(v.start)}</b> · ${v.items.filter((e) => e.kind === "view").length} pages · ${admSecs(v.secs)} reading · ${admE([v.device, v.browser, v.os].filter(Boolean).join(", "))}${v.ref ? " · from " + admE(v.ref) : ""}</summary><ol class="admtl">${v.items.map(item).join("")}</ol></details>`).join("") : `<p class="admnone">No visits recorded yet. Counting started on November 27, 2026.</p>`;
}
async function admUser(el, id) {
  const d = await admRpc("admin_user", { p_id: id }, "user" + id, 30000);
  const u = d.user || {};
  const p = d.prefs || {};
  const ev = d.events || [];
  const visits = admVisits(ev);
  const n = p.notify || {};
  const favs = Array.isArray(p.shortlist) ? p.shortlist : [];
  const pagesSeen = {};
  ev.filter((e) => e.kind === "view").forEach((e) => (pagesSeen[e.page] = (pagesSeen[e.page] || 0) + 1));
  const topSeen = Object.entries(pagesSeen).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const firstSeen = ev.length ? ev[ev.length - 1].at : null;
  const beforeSignup = ev.filter((e) => e.kind === "view" && !e.signed_in && new Date(e.at) < new Date(u.created_at)).length;
  el.innerHTML = `<p><button type="button" class="admbtn" data-admback>← All members</button></p>
    <div class="admuserhead"><span class="hubinit">${admE(((p.username || u.email || "?")[0] || "?").toUpperCase())}</span><div><h3>${admE(p.username || (u.email || "").split("@")[0])}</h3><p>${admE(u.email)} · joined ${admDate(u.created_at)} · last signed in ${admAgo(u.last_sign_in_at)}${u.email_confirmed_at ? "" : " · <b>email not confirmed</b>"}</p></div></div>
    <div class="admkpis small">${admKpi("Page views", admN(ev.filter((e) => e.kind === "view").length), firstSeen ? "since " + admDate(firstSeen) : "none recorded yet")}${admKpi("Visits", admN(visits.length), `${d.devices} device${d.devices === 1 ? "" : "s"}`)}${admKpi("Before signing up", admN(beforeSignup), "page views")}${admKpi("Favorites", admN(favs.length), `${(p.note_keys || []).length} notes`)}</div>
    <div class="admgrid">
      ${admCard("Favorites and picks", `${favs.length ? `<ul class="admchips">${favs.map((k) => `<li>${admLink(k, admKeyName(k))}</li>`).join("")}</ul>` : `<p class="admnone">No favorites.</p>`}
        <h4>Top picks</h4>${(p.top_picks || []).length ? `<ol class="admol">${p.top_picks.map((k) => `<li>${admE(admKeyName(k))}</li>`).join("")}</ol>` : `<p class="admnone">None.</p>`}
        <h4>Notes written on</h4>${(p.note_keys || []).length ? `<ul class="admchips">${p.note_keys.map((k) => `<li>${admE(admKeyName(k))}</li>`).join("")}</ul><p class="admhint">Note text is private to the member and isn’t shown here.</p>` : `<p class="admnone">None.</p>`}
        ${p.quiz && p.quiz.top ? `<h4>Quiz matches</h4><ol class="admol">${p.quiz.top.map((t) => `<li>${admE(admKeyName(t.id))} <small>${t.pct}%</small></li>`).join("")}</ol>` : ""}`)}
      ${admCard("Settings", `<dl class="admdl"><dt>Sunday newsletter</dt><dd>${n.email ? "On" : "Off"}</dd><dt>Topics</dt><dd>${admE((n.topics || []).join(", ") || "all")}</dd><dt>Newsletter specialties</dt><dd>${admE((n.specs || []).map(admKeyName).join(", ") || "their favorites")}</dd><dt>Page-change emails</dt><dd>${n.changes ? "On" : "Off"}</dd><dt>CaRMS prep</dt><dd>${p.carms === "true" ? "On" : "Off"}${p.yr ? " · " + admE(p.yr) : ""}${p.applying === "true" ? " · applying" : ""}</dd><dt>Own tier weights</dt><dd>${p.weights && p.weights.on ? "On" : "Off"}</dd><dt>Consent</dt><dd>${u.consent && u.consent.privacy_version ? "Privacy policy of " + admE(u.consent.privacy_version) : "–"}</dd></dl>`)}
      ${admCard("Most-viewed pages", admBars(topSeen.map(([pg, c]) => [admLink(pg), c]), { empty: "No page views recorded yet." }))}
      ${admCard("Emails sent", (d.emails || []).length ? `<ul class="admlist">${d.emails.map((m) => `<li>${admE(m.key)}<small>${admTime(m.sent_at)}</small></li>`).join("")}</ul>` : `<p class="admnone">No emails logged.</p>`)}
      ${(d.feedback || []).length ? admCard("Their feedback", `<ul class="admlist">${d.feedback.map((f) => `<li><b>${admE((typeof HUB_KIND !== "undefined" && HUB_KIND[f.kind]) || f.kind)}</b> · ${admE(f.status || "new")}<small>${admE(f.page || "")} · ${admDate(f.created_at)}</small><p>${admE(f.message)}</p></li>`).join("")}</ul>`, "wide") : ""}
      ${admCard("Visits, newest first", admVisitList(visits), "wide")}
    </div>`;
  el.querySelector("[data-admback]").onclick = () => { ADM.uid = null; admUsers(el); };
}

/* ---------- Devices that keep coming back ---------- */
const admDevName = (v) => [v.device && v.device[0].toUpperCase() + v.device.slice(1), v.browser, v.os].filter(Boolean).join(" · ");
const admGap = (v) => {
  const g = (new Date(v.last) - new Date(v.first)) / 864e5 / Math.max(1, v.days - 1);
  return g < 1.5 ? "daily" : "every " + Math.round(g) + " d";
};
const ADM_DMIN = [2, 3, 5, 7, 10]; // choices for "how many different days counts as coming back"
async function admDevices(el) {
  if (!ADM.dmin) { let m = 0; try { m = +localStorage.getItem("ir-admdmin"); } catch (e) {} ADM.dmin = ADM_DMIN.includes(m) ? m : 3; }
  if (ADM.vid) return admDevice(el, ADM.vid);
  const o = await admRpc("admin_devices");
  // One visit that runs past midnight touches two days, so two-day devices also need two separate visits
  const list = (o.list || []).filter((v) => v.days >= ADM.dmin && (v.days > 2 || v.visits > 1)).map((v) => ({ ...v, gap: (new Date(v.last) - new Date(v.first)) / Math.max(1, v.days - 1) }));
  const q = ADM.dq.toLowerCase();
  const [col, dir] = ADM.dsort;
  const filt = { all: () => true, anon: (v) => !v.user_id, member: (v) => v.user_id, quiet: (v) => Date.now() - new Date(v.last) > 14 * 864e5 };
  const anon = list.filter(filt.anon).length;
  const rows = list
    .filter(filt[ADM.df])
    .filter((v) => !q || [v.vid.slice(0, 5), v.email, v.username, admDevName(v), v.tz, v.ref, v.top && admPage(v.top)].join(" ").toLowerCase().includes(q))
    .sort((a, b) => { const x = a[col], y = b[col]; return (x == null) - (y == null) || (x > y ? 1 : x < y ? -1 : 0) * dir; });
  const th = (c, t) => `<th><button type="button" data-admsort="${c}" class="${col === c ? "on" : ""}">${t}${col === c ? (dir > 0 ? " ▲" : " ▼") : ""}</button></th>`;
  el.innerHTML = `<div class="admkpis small">${admKpi("Keep coming back", admN(list.length), `${admPct(list.length, o.total)}% of ${admN(o.total)} devices`)}${admKpi("Without an account", admN(anon), `${admPct(anon, list.length)}% of these`)}${admKpi("Back this week", admN(list.filter((v) => Date.now() - new Date(v.last) < 7 * 864e5).length), "seen in the last 7 days")}${admKpi("Left out", admN(o.total - list.length), `seen on fewer than ${ADM.dmin} days`)}</div>
    <div class="admfilters admdevf">${[["all", "All"], ["anon", "No account"], ["member", "Members"], ["quiet", "Gone quiet (14 days)"]].map(([k, t]) => `<button type="button" data-admdf="${k}" aria-pressed="${ADM.df === k}">${t} ${admN(list.filter(filt[k]).length)}</button>`).join("")}</div>
    <div class="admrow"><select data-admdmin aria-label="How many days counts as coming back">${ADM_DMIN.map((n) => `<option value="${n}"${ADM.dmin === n ? " selected" : ""}>Came on ${n}+ days</option>`).join("")}</select><input type="search" class="admsearch" data-admdq placeholder="Search by visitor, device, page or source" value="${admE(ADM.dq)}"></div>
    <div class="admscroll"><table class="admtable admusers"><thead><tr>${th("vid", "Visitor")}${th("days", "Days here")}${th("visits", "Visits")}${th("last", "Last seen")}${th("gap", "Comes back")}${th("first", "First seen")}${th("views", "Pages")}${th("top", "Reads most")}${th("ref", "Came from")}</tr></thead>
    <tbody>${rows
      .map((v) => `<tr data-admvid="${admE(v.vid)}" tabindex="0"><td>${v.user_id ? `<b>${admWho(v)}</b>` : `<b>Visitor ${admE(v.vid.slice(0, 5))}</b>`}<small>${admE(admDevName(v))}</small></td><td><b>${admN(v.days)}</b><small>${admN(v.days30)} in 30 d</small></td><td>${admN(v.visits)}</td><td>${admAgo(v.last)}</td><td>${admGap(v)}</td><td>${admDate(v.first)}</td><td>${admN(v.views)}</td><td>${v.top ? admE(admPage(v.top)) : "–"}</td><td>${admE((v.ref || "direct").replace(/^utm:/, "campaign: "))}</td></tr>`)
      .join("") || `<tr><td colspan="9" class="admnone">No devices match.</td></tr>`}</tbody></table></div>
    <p class="admhint">Counted by different days, not visits, since November 27, 2026, so one-time and private-browsing visits stay out. One person on a phone and a laptop counts as two devices. Someone who clears their browser or hasn’t opened the site in Safari for a week can show up as new.</p>`;
  const s = el.querySelector("[data-admdq]");
  s.oninput = () => { ADM.dq = s.value; const pos = s.selectionStart; admDevices(el).then(() => { const n = el.querySelector("[data-admdq]"); n.focus(); n.setSelectionRange(pos, pos); }); };
  const mn = el.querySelector("[data-admdmin]");
  mn.onchange = () => { ADM.dmin = +mn.value; try { localStorage.setItem("ir-admdmin", mn.value); } catch (e) {} admDevices(el); };
  el.querySelectorAll("[data-admdf]").forEach((b) => (b.onclick = () => { ADM.df = b.dataset.admdf; admDevices(el); }));
  el.querySelectorAll("[data-admsort]").forEach((b) => (b.onclick = () => { const c = b.dataset.admsort; ADM.dsort = [c, ADM.dsort[0] === c ? -ADM.dsort[1] : ["vid", "top", "ref", "gap"].includes(c) ? 1 : -1]; admDevices(el); }));
  el.querySelectorAll("tr[data-admvid]").forEach((r) => (r.onclick = r.onkeydown = (e) => { if (e.type === "keydown" && e.key !== "Enter") return; ADM.vid = r.dataset.admvid; admDevices(el); }));
}
async function admDevice(el, vid) {
  const d = await admRpc("admin_device", { p_vid: vid }, "device" + vid, 30000);
  const ev = d.events || [];
  const t = d.totals || {};
  const m = d.member;
  const visits = admVisits(ev);
  const count = (kind, key) => Object.entries(ev.filter((e) => e.kind === kind && e[key]).reduce((a, e) => ((a[e[key]] = (a[e[key]] || 0) + 1), a), {})).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const ref = (ev.slice().reverse().find((e) => e.ref) || {}).ref;
  const now = ev[0] || {};
  el.innerHTML = `<p><button type="button" class="admbtn" data-admback>← All devices</button></p>
    <div class="admuserhead"><div><h3>${m ? `${admWho(m)}’s ${admE(now.device || "device")}` : `Visitor ${admE(vid.slice(0, 5))}`}</h3><p>${admE(admDevName(now))}${now.tz ? " · " + admE(now.tz.replace(/_/g, " ")) : ""} · ${m ? `<button type="button" class="admlinkbtn" data-admuser="${m.id}">Open member page</button>` : "no account"}</p></div></div>
    <div class="admkpis small">${admKpi("Days here", admN(t.days), t.days > 1 ? "comes back " + admGap(t) : "one day so far")}${admKpi("Visits", admN(t.visits), `${admN(t.views)} page views`)}${admKpi("Last seen", admAgo(t.last), "")}${admKpi("First seen", admDate(t.first), "from " + admE((ref || "direct").replace(/^utm:/, "campaign: ")))}</div>
    <div class="admgrid">
      ${admCard("Most-viewed pages", admBars(count("view", "page").map(([p, n]) => [admLink(p), n]), { empty: "No page views recorded." }))}
      ${admCard("Searches and saves", `<h4>Searched for</h4>${admBars(count("search", "label").map(([k, n]) => [admE(k), n]), { empty: "No searches." })}<h4>Saved</h4>${admBars(count("save", "label").map(([k, n]) => [admE(admKeyName(k)), n]), { empty: "Nothing saved." })}`)}
      ${admCard("Visits, newest first", admVisitList(visits), "wide")}
    </div>`;
  admWire(el);
  el.querySelector("[data-admback]").onclick = () => { ADM.vid = null; admDevices(el); };
}

/* ---------- Pages ---------- */
async function admPages(el) {
  const o = await admRpc("admin_overview", { p_days: ADM.days });
  const all = o.pages || [];
  const type = (h) => { const id = h.replace(/^#/, ""); return /^sub-/.test(id) ? "Subspecialty" : /^res-/.test(id) ? "Residency" : S.find((s) => s.id === id) ? "Specialty" : GUIDES[id] ? "Guide" : "Other"; };
  const q = ADM.pq.toLowerCase();
  const rows = all.filter((p) => !q || admPage(p.page).toLowerCase().includes(q) || p.page.includes(q));
  const spec = {};
  all.forEach((p) => { const s = admSpecOf(p.page); if (!s) return; const r = (spec[s] = spec[s] || { views: 0, people: 0, main: 0, res: 0, sub: 0 }); r.views += p.views; r.people += p.visitors; if (/^#sub-/.test(p.page)) r.sub += p.views; else if (/^#res-/.test(p.page)) r.res += p.views; else r.main += p.views; });
  const never = S.filter((s) => !spec[s.id]).map((s) => s.name);
  el.innerHTML = `<div class="admgrid">
    ${admCard("Specialties, all their pages together", `<div class="admscroll"><table class="admtable"><thead><tr><th>Specialty</th><th>Views</th><th>People (sum)</th><th>Main page</th><th>Residency</th><th>Subspecialties</th></tr></thead><tbody>${Object.entries(spec).sort((a, b) => b[1].views - a[1].views).map(([s, r]) => `<tr><td>${admLink("#" + s, (slLabel(s) || {}).name)}</td><td><b>${admN(r.views)}</b></td><td>${admN(r.people)}</td><td>${admN(r.main)}</td><td>${admN(r.res)}</td><td>${admN(r.sub)}</td></tr>`).join("") || `<tr><td colspan="6" class="admnone">No views yet.</td></tr>`}</tbody></table></div>${all.length && never.length ? `<p class="admhint"><b>No views in this period:</b> ${admE(never.join(", "))}.</p>` : ""}`, "wide")}
    ${admCard("Every page", `<div class="admrow"><input type="search" class="admsearch" data-admpq placeholder="Filter pages" value="${admE(ADM.pq)}"></div><div class="admscroll"><table class="admtable"><thead><tr><th>Page</th><th>Type</th><th>Views</th><th>People</th><th>Avg time</th></tr></thead><tbody>${rows.map((p) => `<tr><td>${admLink(p.page)}<small>${admE(p.page)}</small></td><td>${type(p.page)}</td><td><b>${admN(p.views)}</b></td><td>${admN(p.visitors)}</td><td>${admSecs(p.secs)}</td></tr>`).join("") || `<tr><td colspan="5" class="admnone">No page views in this period.</td></tr>`}</tbody></table></div>`, "wide")}
  </div>`;
  const s = el.querySelector("[data-admpq]");
  s.oninput = () => { ADM.pq = s.value; const pos = s.selectionStart; admPages(el).then(() => { const n = el.querySelector("[data-admpq]"); n.focus(); n.setSelectionRange(pos, pos); }); };
}

/* ---------- Feedback ---------- */
const ADM_ST = { new: "Received", reviewing: "Reviewing", fixed: "Fixed", wont_fix: "Won’t change" };
async function admFeedback(el) {
  const all = await admRpc("admin_feedback", {}, "admin_feedback", 20000);
  const filt = { open: (f) => f.status === "new" || f.status === "reviewing", all: () => true, fixed: (f) => f.status === "fixed", wont_fix: (f) => f.status === "wont_fix" };
  const list = all.filter(filt[ADM.fb]);
  const kinds = {};
  all.forEach((f) => (kinds[f.kind] = (kinds[f.kind] || 0) + 1));
  el.innerHTML = `<div class="admkpis small">${admKpi("New", admN(all.filter((f) => f.status === "new").length), "not looked at yet")}${admKpi("Reviewing", admN(all.filter((f) => f.status === "reviewing").length), "")}${admKpi("Fixed", admN(all.filter((f) => f.status === "fixed").length), "")}${admKpi("All time", admN(all.length), Object.entries(kinds).map(([k, n]) => `${n} ${((typeof HUB_KIND !== "undefined" && HUB_KIND[k]) || k).toLowerCase()}`).join(" · "))}</div>
    <div class="admfilters">${[["open", "Needs a reply"], ["all", "All"], ["fixed", "Fixed"], ["wont_fix", "Won’t change"]].map(([k, t]) => `<button type="button" data-admfb="${k}" aria-pressed="${ADM.fb === k}">${t}</button>`).join("")}</div>
    ${list.length ? list.map((f) => `<form class="admfb" data-admfbid="${f.id}"><div class="admfbhead"><span class="admtag k-${admE(f.kind)}">${admE((typeof HUB_KIND !== "undefined" && HUB_KIND[f.kind]) || f.kind)}</span><b>${f.page ? admE(f.page) : "No page"}</b><small>${f.user_id ? `<button type="button" class="admlinkbtn" data-admuser="${f.user_id}">${admE(f.username || (f.email || "").split("@")[0])}</button>` : admE(f.email || "deleted account")} · ${admTime(f.created_at)}</small></div>
      <p class="admmsg">${admE(f.message)}</p>
      <label class="admf"><span>Reply (the member sees this in Profile → Settings → Your reports)</span><textarea rows="2" maxlength="4000" name="reply">${admE(f.reply || "")}</textarea></label>
      <div class="admrow"><select name="status" aria-label="Status">${Object.entries(ADM_ST).map(([k, t]) => `<option value="${k}"${f.status === k ? " selected" : ""}>${t}</option>`).join("")}</select><button class="admbtn primary" type="submit">Save</button>${f.email ? `<a class="admbtn" href="mailto:${admE(f.email)}?subject=${encodeURIComponent("Your Project Infrared report")}">Email them</a>` : ""}<span class="admsaved" role="status"></span></div></form>`).join("") : `<p class="admnone">Nothing here.</p>`}`;
  el.querySelectorAll("[data-admfb]").forEach((b) => (b.onclick = () => { ADM.fb = b.dataset.admfb; admFeedback(el); }));
  el.querySelectorAll("form[data-admfbid]").forEach((f) => (f.onsubmit = async (e) => {
    e.preventDefault();
    const out = f.querySelector(".admsaved");
    out.textContent = "Saving…";
    const { error } = await Acct.sb.rpc("admin_feedback_set", { p_id: +f.dataset.admfbid, p_status: f.status.value, p_reply: f.reply.value });
    if (error) return (out.textContent = "Couldn’t save: " + error.message);
    const row = all.find((x) => x.id === +f.dataset.admfbid);
    if (row) { row.status = f.status.value; row.reply = f.reply.value.trim() || null; }
    out.textContent = "Saved";
    setTimeout(() => admFeedback(el), 700);
  }));
  admWire(el);
}

/* ---------- Email and news ---------- */
async function admEmail(el) {
  const c = await admRpc("admin_content");
  const byKind = {};
  const group = (k) => (/^weekly/.test(k) ? "Sunday newsletter" : /^\d{4}-/.test(k) ? "CaRMS reminders" : /^change/.test(k) ? "Page-change emails" : k);
  (c.emails || []).forEach((e) => (byKind[group(e.k)] = (byKind[group(e.k)] || 0) + e.n));
  const byDay = {};
  (c.emails || []).forEach((e) => (byDay[e.d] = (byDay[e.d] || 0) + e.n));
  const covered = new Set((c.news_specs || []).map((x) => x.k));
  const uncovered = S.filter((s) => !covered.has(s.id)).map((s) => s.name);
  const last = (c.sweeps || [])[0];
  el.innerHTML = `<div class="admkpis small">${admKpi("Newsletter subscribers", admN(c.subs), "")}${admKpi("Emails sent", admN(c.email_total), "all time")}${admKpi("News stories", admN(c.news_total), "published")}${admKpi("Last news check", last ? admAgo(last.ran_at) : "–", last ? `${last.found} new stories` : "")}</div>
    <div class="admgrid">
      ${admCard("Emails in the last 90 days", admBars(Object.entries(byKind).sort((a, b) => b[1] - a[1]).map(([k, n]) => [admE(k), n]), { empty: "No emails logged." }) + `<h4>By day</h4>` + admBars(Object.entries(byDay).sort((a, b) => (a[0] < b[0] ? 1 : -1)).slice(0, 14).map(([d, n]) => [admDate(d + "T12:00:00"), n])))}
      ${admCard("What subscribers chose", `<h4>Specialties picked for the newsletter</h4>${admBars((c.sub_specs || []).slice(0, 12).map((x) => [admE(admKeyName(x.k)), x.n]), { empty: "Everyone gets their favorites (no custom picks yet)." })}`)}
      ${admCard("Weekly news checks", `<table class="admtable"><thead><tr><th>Ran</th><th>Found</th><th>Note</th></tr></thead><tbody>${(c.sweeps || []).map((s) => `<tr><td>${admTime(s.ran_at)}</td><td>${s.found == null ? "–" : s.found}</td><td><small>${admE(s.note || "")}</small></td></tr>`).join("")}</tbody></table>`, "wide")}
      ${admCard("Stories added per week", admBars((c.news_weeks || []).slice().reverse().map((w) => ["Week of " + admDate(w.wk + "T12:00:00"), w.n])) + `<h4>By kind</h4>` + admBars(Object.entries(c.news_kinds || {}).sort((a, b) => b[1] - a[1]).map(([k, n]) => [admE(k), n])))}
      ${admCard("News coverage by page", admBars((c.news_specs || []).slice(0, 15).map((x) => [admLink("#" + x.k, admKeyName(x.k)), x.n])) + (uncovered.length ? `<p class="admhint"><b>No stories yet:</b> ${admE(uncovered.join(", "))}.</p>` : ""))}
      ${admCard("Recent page-change notes", `<ul class="admlist">${(c.updates || []).map((u) => `<li>${admE(u.title)}<small>${admDate(u.day + "T12:00:00")} · ${admE((u.specs || []).map(admKeyName).join(", "))}</small></li>`).join("")}</ul>`, "wide")}
    </div>
    <section class="admcard wide"><h3>This device</h3><p class="admhint">Your visits are never counted while you’re logged in to this account, and any browser you’ve logged in on stays excluded even after you log out. On a device where you never log in, you can turn counting off here.</p>
      <label class="admswitch"><input type="checkbox" data-admnotrack${(() => { try { return localStorage.getItem("ir-notrack") === "1" ? " checked" : ""; } catch (e) { return ""; } })()}> Don’t count visits from this browser</label></section>`;
  const t = el.querySelector("[data-admnotrack]");
  t.onchange = () => { try { t.checked ? localStorage.setItem("ir-notrack", "1") : localStorage.removeItem("ir-notrack"); } catch (e) {} };
}

/* ---------- hooks ---------- */
async function adminCheck() {
  Acct.admin = false;
  if (!Acct.user) return;
  const { data } = await Acct.sb.rpc("is_admin");
  Acct.admin = data === true;
  if (Acct.admin) {
    irTrack("view"); // tells the server to leave this browser out of the numbers
    IRT.send();
    if (hashParts()[0] === "account") renderAccount();
  }
}

// Sends every account email (confirm, reset, log-in link, email change) for Infrared, UltraViolet and Gamma.
// Supabase's "Send Email" auth hook calls this. It picks the site the person was on and sends that site's
// own email from that site's own address, through Resend.
// Secrets: RESEND_API_KEY (already set), SEND_EMAIL_HOOK_SECRET (from Authentication > Hooks).
// Optional: GAMMA_FROM to change Gamma's sender.
import { Webhook } from "https://esm.sh/standardwebhooks@1.0.0";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { tpl } from "./templates.ts";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const RESEND = Deno.env.get("RESEND_API_KEY") || "";
const SECRET = (Deno.env.get("SEND_EMAIL_HOOK_SECRET") || "").replace("v1,whsec_", "");

type Site = "ir" | "uv" | "ga";
const SITES: Record<Site, { name: string; home: string; from: string }> = {
  ir: { name: "Project Infrared", home: "https://projectinfrared.org", from: "Project Infrared <noreply@projectinfrared.org>" },
  uv: { name: "Project UltraViolet", home: "https://projectuv.com", from: "Project UltraViolet <noreply@projectuv.com>" },
  ga: { name: "Project Gamma", home: "https://deniz-dk.github.io/projectgamma", from: Deno.env.get("GAMMA_FROM") || "Project Gamma <noreply@projectinfrared.org>" },
};
const BY_NAME: Record<string, Site> = { infrared: "ir", ultraviolet: "uv", gamma: "ga", ir: "ir", uv: "uv", ga: "ga" };
const SUBJECT: Record<string, string> = {
  signup: "Confirm your email", recovery: "Reset your password", magiclink: "Your log-in link", email_change: "Confirm your new email",
};

function siteFromUrl(u: string): Site | null {
  for (const k of Object.keys(SITES) as Site[]) if (u && u.startsWith(SITES[k].home)) return k;
  return null;
}

async function pickSite(user: any, redirect: string): Promise<Site> {
  const s = siteFromUrl(redirect) || BY_NAME[String(user?.user_metadata?.site || "")];
  if (s) return s;
  try { // a request with no site on it: use the first site this person joined
    const sb = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data } = await sb.from("site_members").select("site").eq("user_id", user.id).order("joined_at").limit(1);
    if (data?.[0] && BY_NAME[data[0].site]) return BY_NAME[data[0].site];
  } catch (_) { /* fall through */ }
  return "ir";
}

// Where a sign-up link goes: the page the request came from (Supabase has already checked it against the
// allowed redirect list), so a test copy of a site gets its own link. Otherwise the site's home.
function homeFor(site: Site, redirect: string): string {
  if (redirect && (siteFromUrl(redirect) === site || !siteFromUrl(redirect))) {
    try { const u = new URL(redirect); if (u.protocol === "https:") return (u.origin + u.pathname).replace(/\/+$/, ""); } catch (_) { /* ignore */ }
  }
  return SITES[site].home;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function render(site: Site, kind: string, v: { token: string; hash: string; confirm: string; home: string }) {
  const t = tpl(site, kind);
  return t.replaceAll("{{ .Token }}", esc(v.token)).replaceAll("{{ .TokenHash }}", encodeURIComponent(v.hash))
    .replaceAll("{{ .ConfirmationURL }}", esc(v.confirm)).replaceAll("{{ .Home }}", esc(v.home));
}

// Short emails for kinds the sites don't have their own design for (a re-check code, security notices)
function plain(site: Site, title: string, body: string) {
  const s = SITES[site];
  return `<!doctype html><html><body style="margin:0;padding:24px 12px;background:#f4f4f5;font-family:Helvetica,Arial,sans-serif;color:#141416">` +
    `<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#fff;border:1px solid #dddde1;border-radius:16px"><tr><td style="padding:26px 28px">` +
    `<p style="margin:0 0 6px;font-size:13px;font-weight:700;color:#5e6168">${s.name}</p><h1 style="margin:0 0 12px;font-size:22px">${title}</h1>` +
    `<p style="margin:0;font-size:15px;line-height:1.55;color:#3d4047">${body}</p>` +
    `<p style="margin:20px 0 0;font-size:12px;color:#8a8d94"><a href="${s.home}/" style="color:#8a8d94">${s.name}</a></p></td></tr></table></body></html>`;
}

async function send(site: Site, to: string, subject: string, html: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: SITES[site].from, to: [to], subject, html }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status}: ${await r.text()}`);
}

function fail(code: number, message: string) {
  return Response.json({ error: { http_code: code, message } }, { status: code });
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("not allowed", { status: 405 });
  if (!SECRET || !RESEND) return fail(500, "Account email sender is not set up");
  const raw = await req.text();
  let ev: any;
  try { ev = new Webhook(SECRET).verify(raw, Object.fromEntries(req.headers)); }
  catch (_) { return fail(401, "Bad signature"); }

  const user = ev.user || {};
  const d = ev.email_data || {};
  const type: string = d.email_action_type;
  const redirect: string = d.redirect_to || "";
  const site = await pickSite(user, redirect);
  const name = SITES[site].name;
  const verify = (hash: string, t: string) =>
    `${URL_}/auth/v1/verify?token=${encodeURIComponent(hash)}&type=${t}&redirect_to=${encodeURIComponent(redirect || SITES[site].home)}`;
  const home = homeFor(site, redirect);

  try {
    if (type === "signup" || type === "invite") {
      const kind = "signup";
      await send(site, user.email, `${SUBJECT[kind]} for ${name}`, render(site, kind, { token: d.token, hash: d.token_hash, confirm: verify(d.token_hash, type), home }));
    } else if (type === "recovery" || type === "magiclink" || type === "email") {
      const kind = type === "recovery" ? "recovery" : "magiclink";
      const t = type === "email" ? "magiclink" : type;
      await send(site, user.email, `${SUBJECT[kind]} for ${name}`, render(site, kind, { token: d.token, hash: d.token_hash, confirm: verify(d.token_hash, t), home }));
    } else if (type === "email_change") {
      const subj = `${SUBJECT.email_change} for ${name}`;
      // Field names are swapped in Supabase's payload: token_hash goes to the NEW address, token_hash_new to the current one.
      if (d.token_hash && user.new_email) {
        await send(site, user.new_email, subj, render(site, "email_change", { token: d.token_new || d.token, hash: d.token_hash, confirm: verify(d.token_hash, "email_change"), home }));
      }
      if (d.token_hash_new && user.email) {
        await send(site, user.email, subj, render(site, "email_change", { token: d.token, hash: d.token_hash_new, confirm: verify(d.token_hash_new, "email_change"), home }));
      }
    } else if (type === "reauthentication") {
      await send(site, user.email, `Your ${name} code`, plain(site, "Your code", `Type this code to confirm it’s you: <strong style="font-size:22px;letter-spacing:4px">${esc(String(d.token || ""))}</strong>`));
    } else if (type && type.endsWith("_notification")) {
      const what: Record<string, string> = {
        password_changed_notification: "Your password was changed.",
        email_changed_notification: "The email on your account was changed.",
        mfa_factor_enrolled_notification: "Two-step sign-in was turned on for your account.",
        mfa_factor_unenrolled_notification: "Two-step sign-in was turned off for your account.",
        identity_linked_notification: "A new sign-in method was linked to your account.",
        identity_unlinked_notification: "A sign-in method was removed from your account.",
        phone_changed_notification: "The phone number on your account was changed.",
      };
      const to = type === "email_changed_notification" && d.old_email ? d.old_email : user.email;
      if (to) await send(site, to, `A change to your ${name} account`, plain(site, "A change to your account", `${what[type] || "Something changed on your account."} If this wasn’t you, reset your password right away.`));
    }
  } catch (e) {
    console.error(String(e));
    return fail(500, "Could not send the email");
  }
  return Response.json({});
});

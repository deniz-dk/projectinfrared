// The sites' own account emails (same as the Supabase templates each site used before), built per site.
type S = { name: string; home: string; link: string; linkText: string; accent: string; btn: string; btnText: string; saves: string };
export const LOOK: Record<string, S> = {
  ir: { name: "Project Infrared", home: "https://projectinfrared.org", link: "https://projectinfrared.org", linkText: "projectinfrared.org", accent: "#c8102e",
    btn: "background:#c8102e;box-shadow:0 3px 8px rgba(200,16,46,0.32);", btnText: "#ffffff", saves: "favorites, notes, quiz results and residency prep" },
  uv: { name: "Project UltraViolet", home: "https://projectuv.com", link: "https://projectuv.com", linkText: "projectuv.com", accent: "#7c3aed",
    btn: "background:#7c3aed;box-shadow:0 3px 8px rgba(124,58,237,0.32);", btnText: "#ffffff", saves: "schools, deadlines and checklist" },
  ga: { name: "Project Gamma", home: "https://deniz-dk.github.io/projectgamma", link: "https://deniz-dk.github.io/projectgamma/", linkText: "deniz-dk.github.io/projectgamma", accent: "#15803d",
    btn: "background:#22c55e;background-image:linear-gradient(120deg,#c9f53b 0%,#2fcd66 52%,#17bba6 100%);box-shadow:0 3px 8px rgba(34,197,94,0.32);", btnText: "#06220f", saves: "progress through the Schulich notes" },
};

const FONT = "font-family:'Archivo Narrow','Arial Narrow',Arial,sans-serif;font-weight:800;";
const P = 'style="margin:22px 0 0;font-size:13px;line-height:1.5;color:#5e6168;"';

function button(s: S, href: string, label: string) {
  return `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:10px;${s.btn}">\n` +
    `<a href="${href}" style="display:inline-block;padding:13px 22px;font-size:15px;font-weight:700;color:${s.btnText};text-decoration:none;border-radius:10px;">${label}</a>\n</td></tr></table>\n`;
}
const fallback = (href: string) => `<p ${P}>If the button doesn’t work, paste this link into your browser:<br><a href="${href}" style="color:#1f5f9e;word-break:break-all;">${href}</a></p>\n`;

function page(s: S, title: string, eyebrow: string, lead: string, middle: string, foot: string) {
  return `<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${title}</title></head>\n` +
    `<body style="margin:0;padding:0;background:#f4f4f5;">\n<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:32px 12px;">\n<tr><td align="center">\n` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #dddde1;border-radius:16px;overflow:hidden;font-family:'Public Sans',Helvetica,Arial,sans-serif;color:#141416;">\n` +
    `<tr><td style="background:#0b0b0d;padding:22px 28px;">\n<table role="presentation" cellpadding="0" cellspacing="0"><tr>\n` +
    `<td style="vertical-align:middle;"><img src="${s.home}/icon-192.png" width="36" height="36" alt="" style="display:block;border:0;border-radius:9px;"></td>\n` +
    `<td style="vertical-align:middle;padding-left:12px;${FONT}font-size:19px;letter-spacing:0.5px;text-transform:uppercase;color:#ffffff;">${s.name}</td>\n</tr></table>\n</td></tr>\n` +
    `<tr><td style="padding:30px 28px 8px;">\n<p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:${s.accent};">${eyebrow}</p>\n` +
    `<h1 style="margin:0 0 14px;${FONT}font-size:30px;line-height:1.05;text-transform:uppercase;color:#141416;">${title === "Confirm your account" ? "Confirm your email" : title}</h1>\n` +
    `<p style="margin:0 0 24px;font-size:16px;line-height:1.55;color:#3d4047;">${lead}</p>\n${middle}</td></tr>\n` +
    `<tr><td style="padding:22px 28px 26px;">\n<p style="margin:0;padding-top:16px;border-top:1px solid #ececef;font-size:12px;line-height:1.5;color:#8a8d94;">${foot}<br>${s.name} · <a href="${s.link}" style="color:#8a8d94;">${s.linkText}</a></p>\n</td></tr>\n` +
    `</table>\n</td></tr></table>\n</body></html>\n`;
}

export function tpl(site: string, kind: string): string {
  const s = LOOK[site];
  const C = "{{ .ConfirmationURL }}";
  if (kind === "signup") {
    const href = "{{ .Home }}/?token_hash={{ .TokenHash }}&amp;type=signup";
    return page(s, "Confirm your account", "Welcome", `Thanks for signing up. Confirm your email to save your ${s.saves} to your account.`,
      button(s, href, "Confirm my email") +
      `<p style="margin:24px 0 8px;font-size:14px;line-height:1.5;color:#3d4047;">Or type this code on the sign-up screen:</p>\n` +
      `<p style="margin:0;font-family:Menlo,Consolas,'Courier New',monospace;font-size:28px;font-weight:700;letter-spacing:6px;color:#141416;">{{ .Token }}</p>\n` +
      fallback(href) + `<p style="margin:12px 0 0;font-size:13px;line-height:1.5;color:#5e6168;">The link and code work once and expire after an hour.</p>\n`,
      "You’re getting this because someone signed up with this address. If it wasn’t you, ignore this email.");
  }
  if (kind === "recovery") return page(s, "Reset your password", "Password reset", "We got a request to reset the password for your account. The link works once and expires soon.",
    button(s, C, "Choose a new password") + fallback(C), "Didn’t ask for this? Ignore this email and your password stays the same.");
  if (kind === "magiclink") return page(s, "Your log-in link", "Log in", `Click below to log in to ${s.name}. The link works once and expires soon.`,
    button(s, C, "Log in") + fallback(C), "Didn’t ask for this? You can safely ignore this email.");
  return page(s, "Confirm your new email", "Account", `Confirm this address to finish changing the email on your ${s.name} account.`,
    button(s, C, "Confirm new email") + fallback(C), "Didn’t ask for this? Ignore this email and nothing changes.");
}

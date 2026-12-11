/* Project Infrared: two-step sign-in with an authenticator app (Supabase Auth TOTP).
   Profile → Settings → Account and security → Two-step sign-in sets it up or turns it off.
   After a password log-in, an account with an authenticator asks for a 6-digit code before the session counts as
   fully signed in (assurance level aal2). Closing that step signs the browser out again. */
const MFA = { pending: false, on: null, after: "" };

// Is the session waiting for its code? (password done, authenticator enrolled, code not yet entered)
async function mfaNeedsCode() {
  if (!Acct.user) return false;
  const { data, error } = await Acct.sb.auth.mfa.getAuthenticatorAssuranceLevel();
  return !error && data && data.currentLevel === "aal1" && data.nextLevel === "aal2";
}
// Verified authenticator factors on this account
async function mfaFactors() {
  const { data, error } = await Acct.sb.auth.mfa.listFactors();
  if (error) throw error;
  return { verified: data.totp || [], all: data.all || [] };
}
async function mfaRefresh() {
  if (!Acct.user) return (MFA.on = null);
  try {
    MFA.on = (await mfaFactors()).verified.length > 0;
  } catch (e) {
    MFA.on = null;
  }
  return MFA.on;
}
async function mfaPrompt() {
  if (!(await mfaNeedsCode())) return false;
  MFA.pending = true;
  openAcct("mfacode");
  return true;
}
// Leaving the code step without a code signs this browser out, so a password alone never gets in
function mfaWatchClose() {
  const d = acctDialog();
  if (d.dataset.mfaWatch) return;
  d.dataset.mfaWatch = "1";
  d.addEventListener("close", () => {
    if (!MFA.pending) return;
    MFA.pending = false;
    Acct.sb.auth.signOut({ scope: "local" }).then(() => acctAfterSignOut && acctAfterSignOut());
  });
}

const mfaQrSrc = (q) => (/^data:/.test(q) ? q : "data:image/svg+xml;utf-8," + encodeURIComponent(q));
const mfaKey = (k) => acctEsc(String(k || "").replace(/(.{4})/g, "$1 ").trim());
const mfaCodeField = `<label class="acctf"><span>6-digit code from the app</span><input id="a_totp" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required></label>`;

Object.assign(VIEWS, {
  // Shown after the password when the account has an authenticator
  mfacode: () => `<h2 id="accttitle">Enter your code</h2><p class="acctnote">Open your authenticator app and type the 6-digit code for Project Infrared. Codes change every 30 seconds.</p>
    <form data-f="mfacode">${mfaCodeField}<p class="accterr" role="alert"></p><button class="btn acctgo" type="submit">Continue</button></form>
    <p class="acctalt"><button type="button" data-close>Cancel and log out</button></p>`,
  // Settings: on, off, or setting up
  mfa: (st) => {
    if (st && st.qr)
      return `<h2 id="accttitle">Set up two-step sign-in</h2>
    <ol class="mfasteps"><li>Open an authenticator app on your phone, like Google Authenticator, Microsoft Authenticator or 1Password.</li><li>Add an account and scan this code.</li></ol>
    <img class="mfaqr" src="${acctEsc(mfaQrSrc(st.qr))}" alt="QR code for your authenticator app" width="184" height="184">
    <details class="mfamanual"><summary>Can’t scan it? Type this key instead</summary><code class="mfakey">${mfaKey(st.secret)}</code></details>
    <form data-f="mfaverify" data-factor="${acctEsc(st.id)}"><p class="acctnote">Then type the 6-digit code the app shows.</p>${mfaCodeField}
    <p class="accterr" role="alert"></p><button class="btn acctgo" type="submit">Turn on</button></form>`;
    if (MFA.on)
      return `<h2 id="accttitle">Two-step sign-in is on</h2><p class="acctnote">Each time you log in with your password, you’ll also type a code from your authenticator app.</p>
    <form data-f="mfaoff"><p class="acctnote">Turning it off means your password alone gets into this account.</p><p class="accterr" role="alert"></p><button class="btn acctgo dangerbtn" type="submit">Turn off two-step sign-in</button></form>`;
    return `<h2 id="accttitle">Two-step sign-in</h2><p class="acctnote">Add a code from an authenticator app to your password, so a leaked password alone can’t get into your account.</p>
    <form data-f="mfastart"><p class="accterr" role="alert"></p><button class="btn acctgo" type="submit">Set it up</button></form>`;
  },
});

ERRS.unshift([/invalid totp|invalid.*code|mfa.*verif|challenge.*(expired|not found)/i, "That code didn’t work. Type the newest code from the app; they change every 30 seconds."]);
ERRS.unshift([/aal2|assurance level/i, "For your security, log out and back in with your code first, then try again."]);

const _submitAcctMfa = submitAcct;
submitAcct = async function (kind, f) {
  if (kind === "login") {
    await _submitAcctMfa(kind, f);
    if (Acct.user || (await Acct.sb.auth.getSession()).data.session) await mfaPrompt();
    return;
  }
  if (!["mfacode", "mfastart", "mfaverify", "mfaoff"].includes(kind)) return _submitAcctMfa(kind, f);
  const err = f.querySelector(".accterr"),
    go = f.querySelector(".acctgo"),
    code = () => (f.querySelector("#a_totp") || {}).value.replace(/\D/g, "");
  err.textContent = "";
  go.disabled = true;
  try {
    if (kind === "mfacode") {
      if (code().length !== 6) throw new Error("Type the 6-digit code from the app.");
      const { verified } = await mfaFactors();
      if (!verified.length) throw new Error("No authenticator found on this account.");
      const { error } = await Acct.sb.auth.mfa.challengeAndVerify({ factorId: verified[0].id, code: code() });
      if (error) throw error;
      MFA.pending = false;
      MFA.on = true;
      if (MFA.after === "reset") {
        MFA.after = "";
        openAcct("password", "reset"); // the code came first; now the new password
      } else acctDialog().close();
      if (typeof adminCheck === "function") await adminCheck();
      if (hashParts()[0] === "account") renderAccount();
      return;
    }
    if (kind === "mfastart") {
      // Clear any half-finished setup first, so a fresh code is shown
      const { verified, all } = await mfaFactors();
      if (verified.length) {
        MFA.on = true;
        return openAcct("mfa");
      }
      for (const x of all.filter((x) => x.factor_type === "totp" && x.status !== "verified")) await Acct.sb.auth.mfa.unenroll({ factorId: x.id });
      const { data, error } = await Acct.sb.auth.mfa.enroll({ factorType: "totp", issuer: "Project Infrared", friendlyName: "Authenticator " + new Date().toISOString().slice(0, 16) });
      if (error) throw error;
      openAcct("mfa", { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
      return;
    }
    if (kind === "mfaverify") {
      if (code().length !== 6) throw new Error("Type the 6-digit code from the app.");
      const { error } = await Acct.sb.auth.mfa.challengeAndVerify({ factorId: f.dataset.factor, code: code() });
      if (error) throw error;
      MFA.on = true;
      openAcct("msg", ["Two-step sign-in is on", "Next time you log in, you’ll type a code from your authenticator app after your password. Keep the app on your phone: without it you can’t get back in."]);
      if (hashParts()[0] === "account") renderAccount();
      return;
    }
    if (kind === "mfaoff") {
      const { verified } = await mfaFactors();
      for (const x of verified) {
        const { error } = await Acct.sb.auth.mfa.unenroll({ factorId: x.id });
        if (error) throw error;
      }
      await Acct.sb.auth.refreshSession();
      MFA.on = false;
      openAcct("msg", ["Two-step sign-in is off", "Your password alone now gets into this account. You can turn it back on any time in Settings."]);
      if (hashParts()[0] === "account") renderAccount();
      return;
    }
  } catch (e) {
    err.textContent = errText(e);
  }
  go.disabled = false;
};

// Opening the dialog: watch for the code step being closed
const _openAcctMfa = openAcct;
openAcct = function (view, arg) {
  if (view === "mfa" && !Acct.user) return _openAcctMfa("login", "");
  if (view !== "mfacode" && MFA.pending) MFA.pending = false; // moving on to another view means the code step is over
  _openAcctMfa(view, arg);
  mfaWatchClose();
  if (view === "mfacode") MFA.pending = true;
};

// A session that reloads mid-way (password done, no code yet) is asked for its code; the admin check waits for it
const _adminCheckMfa = typeof adminCheck === "function" ? adminCheck : null;
adminCheck = async function () {
  // A password-reset link signs in too: ask for the code first, then show the new-password form
  const dlg = document.getElementById("acctdlg");
  if (dlg && dlg.open && dlg.querySelector('form[data-f="password"]')) MFA.after = "reset";
  if (Acct.user && !MFA.pending && (await mfaPrompt())) return;
  MFA.after = "";
  await mfaRefresh();
  if (_adminCheckMfa) await _adminCheckMfa();
  if (hashParts()[0] === "account") renderAccount();
};

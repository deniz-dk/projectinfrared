# Going live with the shared sign-in

Branches: `shared-signin` in projectinfrared, projectultraviolet and projectgamma.
Every step waits on Nali's yes.

## Phase 1: set up the shared database (no site changes)
1. Run 03-shared-core.sql, then 04-uv-move.sql, on Infrared's Supabase project. DONE Dec 13 (migrations
   shared_signin_core, shared_signin_uv_schema, shared_signin_uv_storage). All 29 Infrared accounts are members of Infrared.
2. Dashboard steps on Infrared's project (Nali):
   - Project Settings > Data API > Exposed schemas: add `uv` and `gamma`. Leave `site_admin` out.
   - Authentication > URL Configuration: keep Site URL as https://projectinfrared.org. Add these
     Redirect URLs: `https://projectuv.com/**` and `https://deniz-dk.github.io/projectgamma/**`
     (plus any preview address used for testing).
3. Test with a throwaway email: sign up on each site's test branch, confirm, log in on the other two,
   accept the welcome, save something, delete on one site and check the login still works on the others.

## Phase 2: emails (per-site sender)
4. The edge function `account-email` (supabase/functions/account-email, deployed Dec 13) sends each site's
   own email from its own address: Infrared from noreply@projectinfrared.org, UltraViolet from
   noreply@projectuv.com, Gamma from the GAMMA_FROM secret (default "Project Gamma" at projectinfrared.org,
   since Gamma has no domain of its own). It replaces the Supabase templates, so the templates in this
   folder are only a fallback if the hook is ever turned off.
5. Nali: Authentication > Hooks > Send Email hook > HTTPS, URL
   https://bazqlqgoqamqofgzoioq.supabase.co/functions/v1/account-email, generate the secret, then
   Edge Functions > Secrets > SEND_EMAIL_HOOK_SECRET = that secret. Set the secret before enabling the hook.
   Then send a test reset from each site.

## Phase 3: switch over
6. Copy UltraViolet's data (step 2b in 04-uv-move.sql): its 3 accounts (2 already exist on Infrared by
   email and are matched; 1 is new), profiles, prefs, newsletter log and events. The admin's two-step sign-in already exists on Infrared (same account), so nothing to set up again.
7. Deploy the uv-newsletter function to Infrared's project with its RESEND_API_KEY secret, and move
   the Sunday cron jobs.
8. Merge the three branches to main (UltraViolet and Infrared deploy on Netlify, Gamma on GitHub Pages).
9. After a quiet week, pause UltraViolet's old Supabase project.

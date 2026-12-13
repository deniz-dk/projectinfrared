# Going live with the shared sign-in

Branches: `shared-signin` in projectinfrared, projectultraviolet and projectgamma.
Every step waits on Nali's yes.

## Phase 1: set up the shared database (no site changes)
1. Run 03-shared-core.sql, then 04-uv-move.sql, on Infrared's Supabase project. (Claude can run these.)
2. Dashboard steps on Infrared's project (Nali):
   - Project Settings > Data API > Exposed schemas: add `uv` and `gamma`. Leave `site_admin` out.
   - Authentication > URL Configuration: keep Site URL as https://projectinfrared.org. Add these
     Redirect URLs: `https://projectuv.com/**` and `https://deniz-dk.github.io/projectgamma/**`
     (plus any preview address used for testing).
3. Test with a throwaway email: sign up on each site's test branch, confirm, log in on the other two,
   accept the welcome, save something, delete on one site and check the login still works on the others.

## Phase 2: emails
4. Authentication > Emails > Templates on Infrared's project: paste emails/1-4 and the subjects from
   emails/subjects.txt. Infrared's emails look the same as today. Send a test reset from each site.
5. Sender: Supabase sends every account email from Infrared's sender address. See the open question
   in the report about sending UltraViolet's and Gamma's emails from their own addresses.

## Phase 3: switch over
6. Copy UltraViolet's data (step 2b in 04-uv-move.sql): its 3 accounts (2 already exist on Infrared by
   email and are matched; 1 is new), profiles, prefs, newsletter log and events. Authenticator apps
   don't move: the one person with one sets it up again.
7. Deploy the uv-newsletter function to Infrared's project with its RESEND_API_KEY secret, and move
   the Sunday cron jobs.
8. Merge the three branches to main (UltraViolet and Infrared deploy on Netlify, Gamma on GitHub Pages).
9. After a quiet week, pause UltraViolet's old Supabase project.

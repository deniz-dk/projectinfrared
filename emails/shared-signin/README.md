# Account emails for the shared sign-in

Infrared, UltraViolet and Gamma share one account list on this Supabase project, so Supabase sends
every account email from here. Each template picks its look from the site the person was on:
Infrared red, UltraViolet purple, Gamma green, and a plain black and white version if it can't tell.

Paste each file into Supabase: Authentication > Emails > Templates, the matching template.
`subjects.txt` has the subject line for each one (they also change per site).
These replace the single-site templates in `emails/1-…` to `4-…` once the shared sign-in is live.

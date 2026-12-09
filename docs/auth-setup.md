# Supabase Auth setup

## Production application URL

The NEXUS OS web client is hosted at:

`https://rezamp7027-stack.github.io/NEXUS-OS/`

In Supabase Dashboard → Authentication → URL Configuration:

1. Set **Site URL** to `https://rezamp7027-stack.github.io`.
2. Add `https://rezamp7027-stack.github.io/NEXUS-OS/` to **Redirect URLs**.
3. Do not use a localhost URL as the production Site URL.
4. Local development redirects should be added separately only when needed; the deployed application explicitly sends the production URL for sign-up, confirmation, resend, and password recovery flows.

The browser client uses this production URL as `emailRedirectTo`. Supabase only accepts redirect destinations that match the Site URL or an allowed Redirect URL. Save the dashboard configuration before testing confirmation emails.

## Email delivery

Do not rely on Supabase's default SMTP for production. Configure a verified sender domain and custom SMTP provider in Supabase Dashboard → Authentication → SMTP Settings.

Resend SMTP values:
- Host: `smtp.resend.com`
- Port: `465` (SSL) or `587` (STARTTLS)
- Username: `resend`
- Password: a Resend API key with sending permission
- Sender: an address on the verified domain, e.g. `NEXUS OS <auth@your-domain>`

The Resend account currently has no verified sending domain. Add and verify a domain you own before creating/using an SMTP API key. Keep the API key only in Supabase SMTP settings; never put it in GitHub, Deepnote notebooks, Streamlit source, or the browser.

Keep email confirmation enabled. Also configure password policy, Auth rate limits, and allowed redirect URLs before inviting other users.

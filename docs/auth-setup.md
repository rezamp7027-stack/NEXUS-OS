# Supabase Auth setup

The Command Center is hosted at:

`https://deepnote.com/streamlit-apps/17410473-9366-47be-aecc-d4eb08f12de9`

## Redirect URLs

In Supabase Dashboard → Authentication → URL Configuration:

1. Set the Site URL to the hosted Command Center URL above.
2. Add the exact hosted URL to Additional Redirect URLs.
3. For local development, also add `http://localhost:8501`.
4. Set `NEXUS_APP_URL` to the URL used by the current deployment.

The Streamlit sign-up flow sends this redirect URL to Supabase Auth. The app handles the returned `token_hash` and `type` parameters through the Auth `verify` endpoint before creating a local session.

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

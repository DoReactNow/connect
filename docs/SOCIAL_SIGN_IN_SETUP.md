# Turning on "Continue with Google" and "Continue with Microsoft"

The code is built and deployed. The buttons appear by themselves once the keys below are in GitHub and the site is
redeployed. Only Amit can create the keys (they live in his Google and Microsoft accounts). About 20 minutes in total.

Sign-in returns to Connect at these two addresses — you'll paste them below:
- Google: `https://app.jdconnect.in/api/auth/callback/google`
- Microsoft: `https://app.jdconnect.in/api/auth/callback/microsoft`

The desktop app signs in through the browser (Google doesn't allow sign-in inside desktop apps), so nothing extra is
needed for Windows. Phones use the same keys.

## 1. Google (console.cloud.google.com)
1. Top bar → project picker → **New project** → name `JD Connect` → Create, then select it.
2. **APIs & Services → OAuth consent screen** (Google Auth Platform → Branding):
   - App name `JD Connect`, support email = your Testorithm/JD Fusion address, logo optional.
   - Audience: **External**.
   - Authorised domain: `jdconnect.in`.
   - App home page `https://app.jdconnect.in`, privacy policy `https://app.jdconnect.in/privacy`,
     terms `https://app.jdconnect.in/terms`.
   - Data access / scopes: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` (no others — then Google
     doesn't need a long review).
   - **Publish app** (move from "Testing" to "In production"); otherwise only listed test users can sign in.
3. **Clients → Create client** → type **Web application** → name `Connect web`.
   - Authorised JavaScript origins: `https://app.jdconnect.in`
   - Authorised redirect URIs: `https://app.jdconnect.in/api/auth/callback/google`
   - Create → copy the **Client ID** and **Client secret**.

## 2. Microsoft (entra.microsoft.com, sign in with the Testorithm / JD Fusion Microsoft admin account)
1. **Applications → App registrations → New registration**
   - Name `JD Connect`.
   - Supported account types: **Accounts in any organizational directory and personal Microsoft accounts**.
   - Redirect URI: platform **Web**, `https://app.jdconnect.in/api/auth/callback/microsoft`.
   - Register → copy the **Application (client) ID**.
2. **Certificates & secrets → New client secret** → 24 months → copy the **Value** straight away (it's shown once).
   Put a reminder in your calendar to renew it before it expires.
3. **Token configuration → Add optional claim** → token type **ID** → tick `email`, `verified_primary_email`,
   `xms_edov` → Add (accept "Turn on the Microsoft Graph email permission").
   Connect only accepts a Microsoft sign-in when Microsoft confirms the email really belongs to that person — without
   these claims every Microsoft sign-in is refused (security fix from the 2026-12-10 QA).
4. **API permissions**: `openid`, `email`, `profile`, `offline_access`, `User.Read` (Microsoft Graph, delegated) →
   **Grant admin consent** for your directory.
5. **Branding & properties**: publisher domain `jdconnect.in` if you can verify it (optional — otherwise people see
   "unverified").

## 3. Put the keys in GitHub
GitHub → the `connect` repository → **Settings → Secrets and variables → Actions → Secrets → New repository secret**:

| Name | Value |
|---|---|
| `GOOGLE_CLIENT_ID` | Google Client ID |
| `GOOGLE_CLIENT_SECRET` | Google Client secret |
| `MICROSOFT_CLIENT_ID` | Application (client) ID |
| `MICROSOFT_CLIENT_SECRET` | Client secret **Value** |

Then **Actions → Deploy → Run workflow** (main). After about 8 minutes the buttons appear on the sign-in page.

## 4. Check it
- In a private browser window: app.jdconnect.in/sign-in → Continue with Google → your JD Fusion Google account →
  you land in Connect. Same with Microsoft (your work account).
- Desktop app: Continue with Google opens the browser, then "Open JD Connect" brings you back signed in.
- A Gmail/Outlook personal address with no invite is refused ("work emails only") — that's intended.
- Companies with "Require SSO" switched on can't use Google/Microsoft (also intended).

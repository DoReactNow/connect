# Public launch — Android, iOS, Windows (plan, 26 Nov 2026)

Goal: anyone can download Connect from Google Play, the App Store and as a Windows app, sign up, create their
company and invite their team. One step at a time; Amit approves each step and every store submission.

## Where we are
- Website app.jdconnect.in: sign-up → create organisation → invite works (tested 2026-11-25).
- Phone app 1.0.0 (build 2): in use by JD Fusion; push works on iPhone + Android; updates go over the air.
- Store basics ready (`store/PUBLISH-CHECKLIST.md`): delete-account, privacy/terms/support pages, privacy manifest,
  screenshots, reviewer "App Review" organisation script.
- Windows 0.3.5: installs and updates itself, but **unsigned** → "Windows protected your PC" warning.

## Gaps found (must fix before strangers use it)
1. **Phone app has no way to start.** Someone who installs it from the store, signs in and isn't in a company yet gets
   nowhere (the app only works inside an organisation). Apple's reviewers try exactly this.
2. **Store text** still says "Connect is for organisations that use app.jdconnect.in. Your admin invites you."
3. **No public download page** for the Windows app (only the update feed).
4. **Contact details** on privacy/support pages are blank (`LEGAL_ENTITY_NAME`, `SUPPORT_EMAIL`).
5. **Phone build warning** (expo-doctor: duplicate packages) — fix before the store build.
6. **Paid plans:** billing is off. Apple doesn't allow buying a subscription inside the iPhone app unless it's
   through Apple — so the phone app must never show prices or "Upgrade" links (website only).

## Steps
**Step 1 — Ready for strangers (Claude, no accounts needed)**
- Phone: "Set up your company" (name + web address, template) and "Join with an invite link" for people with no
  organisation; pending invites shown with Accept.
- Store text rewritten for the public; listing for Microsoft Store too.
- `app.jdconnect.in/download`: Windows, Linux (and Mac once signed), App Store / Play badges once live.
- Fix the duplicate phone packages; bump to version 1.1.0 (build 3 / versionCode 3).
- "Create reviewer login" button on `/platform` (no terminal needed), plus a check that no prices show in the phone app.

**Step 2 — Amit: details and decisions**
- Company name and support email for the stores and privacy page (GitHub → Variables `LEGAL_ENTITY_NAME`, `SUPPORT_EMAIL`).
- Store name (suggested **"Connect — Team Chat & Leads"**; plain "Connect" is taken on both stores).
- Windows: **Microsoft Store** (recommended: Microsoft signs it, no warning, updates through the Store; $19 one-time
  company account) and/or a signed download (**Azure Trusted Signing**, about US$10/month, needs company verification).
- Launch price: free for now (billing switched off) — confirm.
- Back up `~/connect-keys` (Android signing key).

**Step 3 — Builds (Claude on this Mac)**
iPhone `.ipa` (Xcode signed in to Testorithm), Android `.aab`, Windows store package / signed installer.

**Step 4 — Test tracks**
TestFlight (iPhone) and Play internal testing with the JD Fusion team for 1–2 days. Fix anything found.

**Step 5 — Submit for review (Amit clicks Submit)**
App Store review 1–3 days, Google Play 1–7 days, Microsoft Store 1–3 days. Then the download page shows the
store badges.

# Office network lock — built 26 Nov 2026 (decision R3-7), off until an owner or admin turns it on

**Amit's concern:** JD Fusion uses IP rules, so staff can only open JD Fusion from the office. But on the office
network, an employee could sign in with a personal email (or a second company), create their own organisation and
use it to send company information out. Connect must stay open to the public, so real users elsewhere can't be blocked.

## Suggestion: "Only JD Fusion on our office network" (Settings → Access (IP))
When a request comes from one of **JD Fusion's own allow-listed office IPs**:
1. Only **JD Fusion accounts** can sign in (people who are members of JD Fusion). Any other account sees
   "This network only allows JD Fusion's Connect".
2. Nobody can **create a new organisation** or **accept an invite to another organisation**.
3. A JD Fusion member who also belongs to another organisation can only open JD Fusion from there (the switcher
   hides the others).
4. Every blocked attempt goes into JD Fusion's audit log (who, which email, when, which IP), and admins can get an alert.

Everywhere else (homes, other companies, mobile data) nothing changes, so public sign-ups keep working.
This is the same idea as Slack's and Microsoft's "tenant restrictions" (they only sell it on their top plans).

**Switch:** off by default; owners turn it on. Owners stay exempt so they can't lock themselves out. It only works
once the office IPs are in Settings → Access (IP).

## What it can't stop (honest limits)
- Phones on **mobile data**, or a laptop on a phone hotspot: those aren't the office IP. Use the existing rules
  (phone app lock, IP allow-list per person) and company policy.
- Other apps (WhatsApp, Gmail, USB sticks). Stopping those needs office firewall / device management (MDM), not
  Connect. We could block the Connect sign-up and create pages on your office firewall too.

## Also worth adding later
- **Signed-in device list** in Members (already there) + "sign out everywhere" when someone leaves.
- **Copy / download limits** for guests and a watermark with the person's name on exported files.

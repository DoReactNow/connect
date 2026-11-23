from kit import *

T = LIGHT
R = [
    ('Scope', 'high', 'decided', 'Chat, tasks and admin console together is too much to ship at once.', 'Build everything, in phases. Next: agree the phase order.'),
    ('Push reliability (Android, India)', 'high', 'accepted', 'OEM battery savers (Xiaomi, Oppo, Vivo) stop delivery even when notifications are switched on.', 'Accepted for office use. Keep the one-time “Allow background activity” step and Notification health — cheap, and they make the fix self-serve.'),
    ('WhatsApp / SMS escalation', 'high', 'removed', 'DLT registration, Meta templates and per-message cost.', 'Removed from the design. OTP and sign-in codes go by email only.'),
    ('Website connector', 'high', 'decided', 'Scraping arbitrary sites is brittle and stores third-party passwords.', 'Replaced by Lead sources (designed): form webhook + email backup from your 3 sites, round-robin to on-shift sales, 15-min first-reply limit, two-way sync with site dashboards for now. Built generic, switched on for your org only.'),
    ('Imports from Zoho Cliq / Slack', 'unknown', 'removed', 'Cliq export depth was unverified.', 'Removed. Start fresh; seed data for testing before going public. CSV upload of users stays.'),
    ('Placeholders', 'low', 'accepted', 'Prices, logo mark and indigo are design-only. Org is JD Fusion; product name is Connect.', 'Accepted as placeholders; not product decisions.'),
    ('Notification health accuracy (iOS)', 'med', 'open', 'APNs gives no delivery receipt; “delivered” needs a device-side ack.', 'Show “last confirmed”, label iOS as estimated until a notification service extension ships.'),
    ('AI summaries', 'med', 'open', 'One wrong summary kills trust; buyers ask where data is processed (DPDP Act 2023).', 'Admin toggle per org, source links, off for DMs by default.'),
    ('Manager dashboard visibility', 'med', 'open', '“Overdue by person” can read as surveillance and invites gaming.', 'Managers see only direct reports; team trends by default.'),
    ('Natural-language quick add', 'med', 'open', '“Fri 5pm”, “05/06”, IST vs US time zones are ambiguous.', 'Always show parsed chips before saving; store UTC + creator TZ.'),
    ('Active-user billing', 'med', 'open', 'Needs a precise “active” definition; variable seats don’t fit fixed subscriptions.', 'Define active; invoice-based billing; capture GSTIN.'),
    ('Guest vs Client roles', 'med', 'open', 'Two external roles multiply permission edge cases.', 'One “Guest” role for v1 with per-channel / per-project sharing.'),
    ('Indian languages', 'low', 'open', 'Plus Jakarta Sans has no Devanagari / Tamil glyphs.', 'Add Noto Sans Devanagari / Tamil to the font stack.'),
    ('Desktop distribution', 'med', 'open', 'Unsigned apps trigger Gatekeeper / SmartScreen warnings.', 'Web + PWA first; signed desktop builds when retention justifies cost.'),
    ('No calls', 'low', 'open', 'Buyers comparing with Cliq/Slack may expect calls.', 'Position as async-first; add a Meet / Zoom link integration.'),
]
SEV = {'high': ('High', 'danger'), 'med': ('Medium', 'warning'), 'low': ('Low', 'neutral'), 'unknown': ('Unknown', 'info')}
ST = {'decided': ('Decided', 'success'), 'accepted': ('Accepted', 'success'), 'removed': ('Removed', 'neutral'), 'changed': ('Needs input', 'brand'), 'open': ('Open', 'warning')}


def risks():
    t = T
    cols = '40px 220px 90px 110px minmax(0, 1fr) minmax(0, 1fr)'
    rows = ''.join(
        f'<div style="display: grid; grid-template-columns: {cols}; gap: 16px; padding: 15px 0; border-top: 1px solid {t["border"]}; align-items: start; {"opacity: .62" if s == "removed" else ""}">'
        f'<span class="tnum" style="font-family: {MONO}; font-size: 12px; color: {t["muted"]}; padding-top: 2px">R{i+1:02d}</span><strong style="font-size: 15px">{a}</strong>'
        f'<span>{pill(t, SEV[sv][0], SEV[sv][1])}</span><span>{pill(t, ST[s][0], ST[s][1])}</span>'
        f'<span style="font-size: 14px; line-height: 21px">{b}</span><span style="font-size: 14px; line-height: 21px; color: {t["text2"]}">{c}</span></div>'
        for i, (a, sv, s, b, c) in enumerate(R))
    head = (f'<div style="display: grid; grid-template-columns: {cols}; gap: 16px; padding-bottom: 10px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}">'
            f'<span>#</span><span>Area</span><span>Severity</span><span>Status</span><span>Risk</span><span>Decision</span></div>')
    n_open = sum(1 for r in R if r[2] == 'open')
    inner = (f'<div style="padding: 56px 64px">{logo(32, True, t["text"])}<h1 style="margin: 22px 0 6px; font-size: 28px; line-height: 34px; font-weight: 700">Risks & decisions log</h1>'
             f'<p style="margin: 0 0 28px; font-size: 15px; color: {t["text2"]}">Updated 23 Nov after review · 7 resolved · {n_open} still open.</p>'
             + card(t, head + rows, 28) + '</div>')
    return fixed(t, inner, 'Connect · Risks & decisions log', 1440, 1900)


if __name__ == '__main__':
    import sys
    open(f'{sys.argv[1]}/Risks.dc.html', 'w').write(risks())

from kit import *

T = LIGHT

PHASES = [
    ('0', 'Foundations', '2–3 weeks', 'brand',
     ['Org (tenant) model, every table scoped by organisation from day one', 'Sign-in: email code, Google, Microsoft', 'Roles: Owner, Admin, Manager, Member, Guest',
      'Per-org feature switches (Leads on for JD Fusion only)', 'Web push + in-app notifications', 'Design tokens → Tailwind; light/dark; comfortable/compact',
      'Deploy on your Hostinger VPS (Docker + Traefik), backups, error logging', 'Seed data: JD Fusion org, test staff, sample leads'],
     'Sign in · Verify code · Foundations · Components', 'You and 2 teammates sign in to the JD Fusion org on web; a test notification arrives on desktop.',
     'Stack confirmation (frontend, database, realtime) · domain for staff emails'),
    ('1', 'Leads (JD Fusion only)', '3–4 weeks', 'success',
     ['Form webhook per site + email-backup intake, duplicate matching', 'Round-robin to selected people, skipping Away/DND', '15-min first-reply limit → reassign + alert admin',
      'Leads inbox, lead detail, status + notes, follow-up reminders', 'Lead dashboard: by site, by salesperson, past-limit list, source health',
      'Two-way sync with Junkyard Gold, Tagore Fusion, Used Engine Transmission dashboards (Connect wins on conflict)'],
     'Leads inbox · Lead sources · Lead dashboard', 'Two weeks with zero manual lead assignment and no lead unanswered past the limit.',
     'Shift hours · who is in each site’s rotation · access to the 3 site folders'),
    ('2', 'Core chat', '4–6 weeks', 'info',
     ['Channels, DMs, groups; threads; mentions; reactions; edits', 'File and image upload with previews; link previews', 'Presence + status menu; typing; read ticks on latest message',
      'Basic search (messages, people, channels) and ⌘K palette', 'Notification settings + Do-not-disturb schedule', 'Desktop via installable web app (PWA) first'],
     'Main chat · Thread · Search · Notifications', 'JD Fusion runs one full week on Connect instead of Zoho Cliq.',
     'Message history limits · file size limits · storage location'),
    ('3', 'Tasks', '4–5 weeks', 'warning',
     ['Tasks + projects; My Tasks; quick add with @ # and dates', 'List, Board and Calendar views', 'Task card in chat; create task from message; channel Tasks tab',
      'Task drawer: checklist, subtasks, comments, attachments, recurrence', 'Review + send-back flow'],
     'My Tasks · Board · List · Calendar · Drawer · Create from message', 'Leads follow-ups and daily ops tracked as tasks for 2 weeks.',
     'Who can assign to whom (anyone vs direct reports)'),
    ('4', 'Mobile apps', '5–6 weeks', 'neutral',
     ['Android first, then iOS', 'Chats, conversation, threads, long-press menu, attachments', 'Leads: new-lead push with Open / Call, lead detail and update',
      'My Tasks with swipe, task detail, quick add', 'Notification health + background-activity setup step'],
     'Mobile boards · New lead push · Lead detail', 'Sales staff can answer a lead from their phone within the time limit.',
     'Android-only at first, or both stores together'),
    ('5', 'Home, Activity, dashboards', '3–4 weeks', 'brand',
     ['Home smart inbox: Needs you, due today, threads you follow', 'Activity feed with filters', 'Full search results page with filters',
      'Manager dashboard (direct reports only)', 'Optional: AI catch-up summaries behind an admin switch'],
     'Home · Activity · Search results · Manager dashboard', 'Managers stop asking for status in chat; they read the dashboard.',
     'AI summaries on or off · dashboard visibility rules'),
    ('6', 'Ready for other companies', '5–7 weeks', 'danger',
     ['Create-organisation wizard, templates, invites, CSV users', 'Members admin, roles matrix, 2FA, sessions, audit log', 'Integrations: incoming webhooks, API keys, a few apps',
      'Billing: plans, Razorpay, GST invoices, active-user counting', 'Signed desktop apps (macOS, Windows), tray, native notifications, auto-update',
      'Public beta with seed-data testing first'],
     'Onboarding · Settings & admin · Billing · Desktop boards', 'First outside company completes signup to first message without help.',
     'Pricing · what “active user” means · SSO in v1 or later'),
]


def plan():
    t = T
    def phase(n, name, dur, kind, scope, screens, done, decide):
        col = {'brand': t['brand'], 'success': t['online'], 'info': t['info'], 'warning': t['away'], 'neutral': t['offline'], 'danger': t['busy']}[kind]
        items = ''.join(f'<li style="display: flex; gap: 8px; font-size: 14px; line-height: 20px; padding: 3px 0">{ic("check", 15, t["text2"], 2)}<span>{s}</span></li>' for s in scope)
        return (f'<article style="display: flex; gap: 0; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; overflow: hidden">'
                f'<div style="flex: 0 0 120px; padding: 22px 18px; background: {t["well"]}; border-right: 1px solid {t["border"]}; display: flex; flex-direction: column; gap: 8px">'
                f'<span aria-hidden="true" style="width: 36px; height: 36px; border-radius: 11px; background: {col}; color: #FFFFFF; font-weight: 800; display: flex; align-items: center; justify-content: center">{n}</span>'
                f'<span style="font-size: 12px; font-weight: 700; color: {t["text2"]}">Phase {n}</span><span class="tnum" style="font-size: 12px; color: {t["muted"]}">{dur}</span></div>'
                f'<div style="flex: 1; min-width: 0; padding: 20px 24px; display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 24px">'
                f'<div><h2 style="margin: 0 0 8px; font-size: 18px; font-weight: 700">{name}</h2><ul style="list-style: none; margin: 0; padding: 0">{items}</ul></div>'
                f'<div style="display: flex; flex-direction: column; gap: 12px">'
                f'<div><div style="font-size: 11px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: {t["text2"]}">Done when</div><div style="font-size: 14px; line-height: 20px; font-weight: 600; margin-top: 4px">{done}</div></div>'
                f'<div><div style="font-size: 11px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: {t["text2"]}">Screens</div><div style="font-size: 13px; color: {t["text2"]}; margin-top: 4px">{screens}</div></div>'
                f'<div style="padding: 10px 12px; border-radius: 10px; background: {t["warnTint"]}"><div style="font-size: 11px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: {t["warning"]}">You decide</div><div style="font-size: 13px; line-height: 19px; margin-top: 2px">{decide}</div></div>'
                f'</div></div></article>')
    rules = ''.join(f'<div style="flex: 1; padding: 16px; border-radius: 14px; background: {t["surface"]}; border: 1px solid {t["border"]}"><div style="font-size: 14px; font-weight: 700">{a}</div><div style="font-size: 13px; line-height: 19px; color: {t["text2"]}; margin-top: 4px">{b}</div></div>'
                    for a, b in [('JD Fusion is customer #1', 'Every phase ships to your team first and must be used for real before the next starts.'),
                                 ('Multi-tenant from day one', 'One org today, many later, with no rebuild. Org-only features sit behind switches.'),
                                 ('One phase at a time', 'Each phase ends with its “done when” test. We don’t start the next until you confirm.')])
    inner = (f'<div style="padding: 56px 64px">{logo(32, True, t["text"])}<h1 style="margin: 22px 0 6px; font-size: 28px; line-height: 34px; font-weight: 700">Build plan · phases</h1>'
             f'<p style="margin: 0 0 22px; font-size: 15px; color: {t["text2"]}">Connect for JD Fusion · prepared for Amit Srivastav · 24 Nov 2026. Durations are rough estimates for one person building with AI — use them for order, not deadlines.</p>'
             f'<div style="display: flex; gap: 14px; margin-bottom: 24px">{rules}</div>'
             f'<div style="display: flex; flex-direction: column; gap: 14px">' + ''.join(phase(*p) for p in PHASES) + '</div></div>')
    return fixed(t, inner, 'Connect · Build plan', 1440, 2500)


if __name__ == '__main__':
    import sys
    open(f'{sys.argv[1]}/PhasePlan.dc.html', 'w').write(plan())

from kit import *
from p5 import settings, sec, srow
from p6 import mphone, back, mib, secl, W, HH

T = LIGHT
SITES = {
    'jyg': ('Junkyard Gold', 'junkyardgold.com', '#B45309', 'JG'),
    'tf': ('Tagore Fusion', 'tagorefusion.com', '#0F766E', 'TF'),
    'uet': ('Used Engine Transmission', 'usedenginetransmission.com', '#1D4ED8', 'UE'),
}
LSTAT = {'New': 'brand', 'Contacted': 'info', 'Quoted': 'warning', 'Follow-up': 'neutral', 'Won': 'success', 'Lost': 'danger'}


def site_badge(k, size=28):
    n, d, c, ini = SITES[k]
    return (f'<span role="img" aria-label="{n}" style="width: {size}px; height: {size}px; flex: 0 0 {size}px; border-radius: {round(size*.28)}px; background: {c}; color: #FFFFFF; '
            f'font-size: {round(size*.38)}px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center">{ini}</span>')


def site_chip(t, k):
    n, d, c, ini = SITES[k]
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px 0 3px; border-radius: 6px; background: {t["hover"]}; font-size: 12px; font-weight: 600; color: {t["text2"]}; white-space: nowrap">'
            f'{site_badge(k, 16)}{n}</span>')


def sla(t, kind, text):
    k = {'ok': 'success', 'soon': 'warning', 'late': 'danger', 'none': 'neutral'}[kind]
    return pill(t, ic('clock', 12, 'currentColor', 2) + text, k)


def lstat(t, s):
    return pill(t, s, LSTAT[s])


LEADS = [
    # name, state, part, vehicle, site, who, sla_kind, sla_text, status, time
    ('Mike Turner', 'TX', 'Engine', '2012 Ford F-150 · 5.0L V8', 'uet', None, 'late', 'Unassigned 3m', 'New', '9:38 PM'),
    ('Sarah Collins', 'OH', 'Transmission', '2015 Honda Accord · automatic', 'jyg', 'ravi', 'soon', '6 min left', 'New', '9:31 PM'),
    ('James Ortiz', 'FL', 'Engine', '2010 Toyota Camry · 2.5L', 'tf', 'karan', 'ok', 'Replied in 4m', 'Quoted', '9:12 PM'),
    ('Linda Brooks', 'GA', 'Transmission', '2017 Chevy Silverado · 6L80', 'uet', 'priya', 'ok', 'Replied in 2m', 'Contacted', '8:55 PM'),
    ('Robert Hayes', 'AZ', 'Engine', '2008 Dodge Ram 1500 · 5.7L HEMI', 'jyg', 'arjun', 'late', 'Overdue 9m', 'New', '8:47 PM'),
    ('Emily Ward', 'NC', 'Engine', '2014 Nissan Altima · 2.5L', 'tf', 'ravi', 'ok', 'Replied in 7m', 'Follow-up', '8:20 PM'),
    ('Daniel Price', 'CA', 'Transmission', '2011 BMW 328i · automatic', 'uet', 'karan', 'ok', 'Replied in 3m', 'Won', '7:58 PM'),
]


def leads_inbox():
    t = T
    chips = ''.join(f'<button class="chip{" chip-on" if on else ""}" aria-pressed="{"true" if on else "false"}" style="height: 30px; padding: 0 11px; font-size: 12px">{l}'
                    + (f'<span class="tnum" style="font-size: 11px; color: {c}">{n}</span>' if n else '') + '</button>'
                    for l, n, on, c in [('All open', '18', True, t['brandText']), ('Unassigned', '1', False, t['danger']), ('Past time limit', '2', False, t['danger']), ('Mine', '', False, ''), ('Won', '', False, '')])

    def row(L, on=False):
        name, st, part, veh, site, who, sk, stx, status, tm = L
        cls = 'row row-on' if on else 'row'
        w = person(t, who, 22) if who else f'<span style="font-size: 12px; font-weight: 700; color: {t["danger"]}">Unassigned</span>'
        return (f'<button class="{cls}" style="gap: 12px; padding: 10px 12px; align-items: center">{site_badge(site, 30)}'
                f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px"><span style="display: flex; gap: 8px; align-items: baseline"><strong style="font-size: 14px">{name}</strong><span style="font-size: 12px; color: {t["muted"]}">{st}</span><span style="flex: 1"></span><span class="tnum" style="font-size: 12px; color: {t["muted"]}">{tm}</span></span>'
                f'<span style="font-size: 13px; color: {t["text2"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{part} · {veh}</span>'
                f'<span style="display: flex; gap: 8px; align-items: center; margin-top: 5px">{w}<span style="flex: 1"></span>{sla(t, sk, stx)}{lstat(t, status)}</span></span></button>')
    lst = (f'<section aria-label="Leads" style="width: 500px; flex: 0 0 500px; display: flex; flex-direction: column; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; overflow: hidden; min-height: 0">'
           f'<div style="padding: 16px 16px 12px; border-bottom: 1px solid {t["border"]}"><div style="display: flex; align-items: center; gap: 8px">{h(t, "Leads", 18, "h1")}'
           f'<span style="font-size: 12px; color: {t["text2"]}">Night shift · 5 on shift</span><span style="flex: 1"></span>{btn(t, "Sources", "s", "settings", hgt=32)}</div>'
           f'<div style="display: flex; gap: 6px; margin-top: 12px; flex-wrap: wrap">{chips}</div>'
           f'<div style="display: flex; gap: 6px; margin-top: 10px">' + ''.join(f'<button class="chip" style="height: 28px; padding: 0 6px 0 4px; font-size: 12px">{site_badge(k, 18)}{SITES[k][0]}</button>' for k in SITES) + '</div></div>'
           f'<div class="scroll" style="flex: 1; min-height: 0; overflow-y: auto; padding: 6px 8px">' + ''.join(row(L, i == 1) for i, L in enumerate(LEADS)) + '</div></section>')

    # detail
    lab = lambda s: f'<div style="font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}; margin: 18px 0 8px">{s}</div>'
    kv = lambda k, v: f'<div style="display: flex; padding: 6px 0; font-size: 14px; border-bottom: 1px solid {t["border"]}"><span style="width: 120px; color: {t["text2"]}">{k}</span><span style="flex: 1; font-weight: 500">{v}</span></div>'
    statuses = ''.join(f'<button class="chip{" chip-on" if s == "New" else ""}" aria-pressed="{"true" if s == "New" else "false"}" style="height: 32px; padding: 0 12px; font-size: 13px">{s}</button>' for s in LSTAT)
    tl = lambda icon, text, tm, col=None: (f'<div style="display: flex; gap: 10px; padding: 6px 0; font-size: 13px; color: {t["text2"]}">{ic(icon, 15, col or t["muted"])}<span style="flex: 1">{text}</span><span class="tnum" style="color: {t["muted"]}">{tm}</span></div>')
    detail = (f'<main style="flex: 1; min-width: 0; display: flex; flex-direction: column; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; overflow: hidden">'
              f'<div style="display: flex; align-items: center; gap: 12px; padding: 16px 20px; border-bottom: 1px solid {t["border"]}">{site_badge("jyg", 40)}'
              f'<div style="flex: 1; min-width: 0"><div style="display: flex; align-items: center; gap: 8px"><h2 style="margin: 0; font-size: 18px; font-weight: 700">Sarah Collins</h2>{lstat(t, "New")}</div>'
              f'<div class="tnum" style="font-size: 13px; color: {t["text2"]}">LD-2041 · from Junkyard Gold form · 9:31 PM IST (11:01 AM EST)</div></div>'
              f'{sla(t, "soon", "First reply due in 6 min")}{ibtn(t, "more", "More")}</div>'
              f'<div class="scroll" style="flex: 1; min-height: 0; overflow-y: auto; padding: 4px 20px 16px">'
              + lab('Request') + kv('Part', 'Transmission · automatic') + kv('Vehicle', '2015 Honda Accord · 2.4L · 4-door') + kv('VIN', f'<span style="font-family: {MONO}; font-size: 13px">[VIN as submitted]</span>')
              + kv('Customer note', '“Need it delivered to Columbus, OH. Car is at a shop, can they install?”')
              + lab('Contact') + kv('Phone', '<a href="#">[phone from form]</a>') + kv('Email', '<a href="#">[email from form]</a>') + kv('Location', 'Columbus, OH · Eastern time (11:01 AM now)')
              + lab('Assignment') + f'<div style="display: flex; align-items: center; gap: 10px">{person(t, "ravi", 28, "Auto-assigned · round-robin #3 of 5")}<span style="flex: 1"></span>{btn(t, "Reassign", "s", hgt=30, fs=12)}</div>'
              + lab('Timeline')
              + tl('zap', 'Received via website form · email backup matched, duplicate ignored', '9:31 PM', t['brandText'])
              + tl('users', 'Assigned to Ravi Kumar (round-robin, on shift)', '9:31 PM')
              + tl('bell', 'Ravi notified on desktop and mobile', '9:31 PM')
              + tl('clock', 'Reassigns to next person at 9:46 PM if no reply', 'pending', t['warning'])
              + '</div>'
              f'<div style="padding: 14px 20px 16px; border-top: 1px solid {t["border"]}; background: {t["well"]}">'
              f'<div style="font-size: 13px; font-weight: 700; margin-bottom: 8px">Update response</div><div role="group" aria-label="Lead status" style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 10px">{statuses}</div>'
              f'<div class="composer" style="display: flex; align-items: center; gap: 8px; border: 1px solid {t["border2"]}; border-radius: 12px; background: {t["surface"]}; padding: 4px 4px 4px 12px">'
              f'<label class="sr" for="ln">Note</label><input id="ln" placeholder="What did the customer say? e.g. Quoted $1,450 incl. shipping, calling back 2 PM EST" style="flex: 1; border: 0; outline: none; background: transparent; height: 36px; font-size: 14px">'
              f'{btn(t, "Follow-up", "s", "calendar", hgt=34)}{btn(t, "Save update", "p", hgt=34)}</div>'
              f'<div style="display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 12px; color: {t["muted"]}">{ic("circlecheck", 13, t["success"], 2)}Updates also sync to the Junkyard Gold dashboard</div></div></main>')
    return shell(t, 'Leads', f'<div style="flex: 1; min-width: 0; display: flex; gap: 12px; padding: 12px">{lst}{detail}</div>', 'Connect · Leads inbox', leads=True)


def lead_sources():
    t = T
    def src(k, leads, pool, intake_ok=True, sync='Synced 1 min ago', sync_k='success'):
        n, d, c, ini = SITES[k]
        return (f'<article style="padding: 16px; border-radius: 14px; border: 1px solid {t["border"]}; background: {t["surface"]}; display: flex; flex-direction: column; gap: 12px">'
                f'<div style="display: flex; align-items: center; gap: 12px">{site_badge(k, 40)}<div style="flex: 1; min-width: 0"><div style="font-size: 15px; font-weight: 700">{n}</div><div style="font-size: 12px; color: {t["text2"]}">{d}</div></div>{toggle(t, True, n + " active")}</div>'
                f'<div style="display: flex; flex-direction: column; gap: 6px; font-size: 13px">'
                f'<div style="display: flex; align-items: center; gap: 8px">{ic("zap", 14, t["success"], 2)}<span style="flex: 1">Website form</span>{pill(t, "Receiving", "success", 11)}</div>'
                f'<div style="display: flex; align-items: center; gap: 8px">{ic("mail", 14, t["success"] if intake_ok else t["warning"], 2)}<span style="flex: 1">Email backup</span>{pill(t, "Receiving" if intake_ok else "No email in 2 days", "success" if intake_ok else "warning", 11)}</div>'
                f'<div style="display: flex; align-items: center; gap: 8px">{ic("reply", 14, t["text2"], 2)}<span style="flex: 1">Sync to site dashboard</span>{pill(t, sync, sync_k, 11)}</div></div>'
                f'<div style="display: flex; align-items: center; gap: 8px; padding-top: 10px; border-top: 1px solid {t["border"]}">{stack(t, pool, 24)}<span style="font-size: 12px; color: {t["text2"]}; flex: 1">{len(pool)} in rotation</span>'
                f'<span class="tnum" style="font-size: 12px; font-weight: 700">{leads} today</span></div></article>')
    cards = (f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px">'
             + src('jyg', 9, ['ravi', 'arjun', 'priya']) + src('tf', 6, ['karan', 'ravi']) + src('uet', 11, ['priya', 'karan', 'arjun', 'sneha'], False, 'Failed · retrying', 'danger') + '</div>')
    cp = lambda label, val: (f'<div style="display: flex; flex-direction: column; gap: 6px; flex: 1; min-width: 0"><span style="font-size: 12px; font-weight: 700; color: {t["text2"]}">{label}</span>'
                             f'<div style="display: flex; gap: 6px"><span style="flex: 1; min-width: 0; height: 36px; display: flex; align-items: center; padding: 0 10px; border-radius: 8px; background: {t["well"]}; border: 1px solid {t["border"]}; font-family: {MONO}; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{val}</span>'
                             f'<button class="btn-s" aria-label="Copy {label}" style="width: 36px; height: 36px">{ic("file", 15)}</button></div></div>')
    intake = sec('Intake · Junkyard Gold', f'<div style="display: flex; gap: 12px; margin-top: 12px">{cp("Form webhook URL (paste into the site)", "https://hooks.jdconnect.in/leads/jyg_[TOKEN]")}{cp("Backup: forward lead emails to", "leads+junkyardgold@in.jdconnect.in")}</div>'
                 + f'<div style="margin-top: 14px">' + table(t, ['Form field', 'Last value received', 'Saved as'], [
                     [f'<span style="font-family: {MONO}; font-size: 12px">full_name</span>', 'Sarah Collins', select(t, '', '', 'Customer name', '180px')],
                     [f'<span style="font-family: {MONO}; font-size: 12px">part_type</span>', 'Transmission', select(t, '', '', 'Part', '180px')],
                     [f'<span style="font-family: {MONO}; font-size: 12px">year_make_model</span>', '2015 Honda Accord', select(t, '', '', 'Vehicle', '180px')],
                     [f'<span style="font-family: {MONO}; font-size: 12px">phone</span>', '[phone]', select(t, '', '', 'Phone', '180px')]], dense=True) + '</div>'
                 + f'<div style="font-size: 12px; color: {t["muted"]}; margin-top: 10px">Duplicates are matched on phone or email within 24 hours, so the same lead arriving by form and email is kept once.</div>',
                 'Each website sends new form submissions here instantly; lead-alert emails are the backup.', btn(t, 'Send test lead', 's', 'send', hgt=32))
    pool = ''.join(f'<div style="display: flex; align-items: center; gap: 12px; padding: 8px 0; border-bottom: 1px solid {t["border"]}">{checkbox(t, on)}{person(t, k, 28, r)}<span style="flex: 1"></span>{pill(t, s, sk, 11)}</div>'
                   for k, r, on, s, sk in [('ravi', 'Sales · 2 open leads', True, 'On shift', 'success'), ('arjun', 'Sales · 4 open leads', True, 'On shift', 'success'),
                                           ('priya', 'Sales · 1 open lead', True, 'Away · skipped', 'warning'), ('karan', 'Sales', False, 'On shift', 'success')])
    rules = sec('Assignment · Junkyard Gold', pool
                + srow('Rotation', 'Round-robin among selected people', seg(t, ['Round-robin', 'Manual'], 'Round-robin'))
                + srow('Only people on shift', 'Skip anyone Away, DND or outside shift hours', toggle(t, True, 'onshift'))
                + srow('Shift hours', 'Applies to this source', f'<span class="tnum" style="font-size: 13px; font-weight: 600; padding: 6px 10px; border-radius: 8px; border: 1px solid {t["border2"]}">[Shift start] – [Shift end] IST</span>')
                + srow('First reply time limit', 'Then reassign to the next person and alert admins', select(t, 'sl', '', '15 minutes', '150px'), True),
                'Who receives new leads from this site.')
    sync = sec('Sync back to the website dashboard', srow('Send status and notes to junkyardgold.com', 'Every status change is posted to the site so both dashboards match', toggle(t, True, 'sync'))
               + srow('Site endpoint', '', f'<span style="font-family: {MONO}; font-size: 12px; color: {t["text2"]}">junkyardgold.com/api/connect-sync</span>')
               + srow('Last sync', 'Retries for 24 hours if the site is down', pill(t, 'OK · 1 min ago', 'success'), True),
               'Temporary — turn off once Connect is the only dashboard.')
    content = (f'<div style="display: flex; gap: 10px; padding: 12px 14px; border-radius: 12px; background: {t["tint"]}; color: {t["brandText"]}; font-size: 13px; font-weight: 600">{ic("info", 16, t["brandText"], 2)}'
               f'<span style="flex: 1">Lead sources is switched on for your organisation only. Other organisations on Connect don’t see it.</span></div>'
               + cards + f'<div style="display: flex; gap: 16px; align-items: flex-start"><div style="flex: 1.15; min-width: 0; display: flex; flex-direction: column; gap: 16px">{intake}{sync}</div><div style="flex: 1; min-width: 0">{rules}</div></div>')
    return settings('Lead sources', 'Lead sources', 'Websites that send leads into Connect', content, btn(t, 'Add website', 'p', 'plus'))


def lead_dashboard():
    t = T
    kpi = lambda label, v, d, kind='neutral': card(t, f'<div style="font-size: 13px; font-weight: 600; color: {t["text2"]}">{label}</div>'
                                                      f'<div class="tnum" style="font-size: 30px; line-height: 38px; font-weight: 700; margin-top: 6px">{v}</div><div style="margin-top: 6px">{pill(t, d, kind, 11)}</div>', 18, 'flex: 1; min-width: 160px')
    kpis = (f'<div style="display: flex; gap: 12px; flex-wrap: wrap">{kpi("New leads tonight", "26", "9 JG · 6 TF · 11 UET")}{kpi("Unanswered past limit", "2", "Needs action now", "danger")}'
            f'{kpi("Median first reply", "4m 10s", "Limit 15 min", "success")}{kpi("Quoted", "11", "42% of tonight")}{kpi("Won this week", "18", "Lead to sale 9%", "success")}</div>')
    late = card(t, f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 8px">{h(t, "Past the time limit")}{count(t, "2", "red")}</div>' + ''.join(
        f'<div class="row" style="gap: 10px; padding: 9px 6px">{site_badge(s, 28)}<span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><strong style="font-size: 13px">{n} · {p}</strong>'
        f'<span style="font-size: 12px; color: {t["text2"]}">{w}</span></span>{sla(t, "late", x)}{btn(t, "Assign", "s", hgt=28, fs=12)}</div>'
        for s, n, p, w, x in [('uet', 'Mike Turner', 'F-150 engine', 'Unassigned — nobody on shift in pool', '3m'), ('jyg', 'Robert Hayes', 'Ram 1500 engine', 'Arjun · reassigning next', '9m')]), 18)
    reps = card(t, h(t, 'By salesperson · tonight', mb=6) + table(t, ['Person', 'Assigned', 'Median first reply', 'Missed limit', 'Quoted', 'Won (week)'], [
        [person(t, 'ravi', 22), '7', '<span class="tnum">3m 05s</span>', pill(t, '0', 'success'), '4', '6'],
        [person(t, 'karan', 22), '6', '<span class="tnum">4m 40s</span>', pill(t, '0', 'success'), '3', '5'],
        [person(t, 'arjun', 22), '6', '<span class="tnum">8m 12s</span>', pill(t, '2', 'danger'), '2', '3'],
        [person(t, 'priya', 22), '5', '<span class="tnum">2m 50s</span>', pill(t, '0', 'success'), '2', '4'],
        [person(t, 'sneha', 22), '2', '<span class="tnum">5m 30s</span>', pill(t, '0', 'success'), '0', '0']], dense=True), 18)
    mx = 12
    bysrc = card(t, f'<div style="display: flex; align-items: center; margin-bottom: 12px">{h(t, "Leads by website · tonight")}<span style="flex: 1"></span>'
                    f'<span style="display: flex; gap: 14px; font-size: 12px; color: {t["text2"]}"><span style="display: inline-flex; align-items: center; gap: 6px"><span style="width: 10px; height: 10px; border-radius: 3px; background: {t["brand"]}"></span>Answered</span>'
                    f'<span style="display: inline-flex; align-items: center; gap: 6px"><span style="width: 10px; height: 10px; border-radius: 3px; background: {t["danger"]}"></span>Past limit</span></span></div>'
                 + ''.join(f'<div style="display: flex; align-items: center; gap: 12px; height: 34px"><span style="width: 210px; display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600">{site_badge(k, 22)}{SITES[k][0]}</span>'
                           f'<div style="flex: 1; display: flex; gap: 2px; height: 14px"><span title="{a} answered" style="width: {a/mx*100:.0f}%; background: {t["brand"]}; border-radius: {"4px 0 0 4px" if l else "4px"}"></span>'
                           + (f'<span title="{l} past limit" style="width: {l/mx*100:.0f}%; background: {t["danger"]}; border-radius: 0 4px 4px 0"></span>' if l else '') + f'</div><span class="tnum" style="width: 70px; font-size: 12px; color: {t["text2"]}">{a+l}{f" · {l} late" if l else ""}</span></div>'
                           for k, a, l in [('jyg', 8, 1), ('tf', 6, 0), ('uet', 10, 1)]), 18)
    health = card(t, h(t, 'Source health', mb=8) + ''.join(
        f'<div style="display: flex; align-items: center; gap: 10px; padding: 8px 0; border-bottom: 1px solid {t["border"]}">{site_badge(k, 24)}<span style="flex: 1; font-size: 13px">{x}</span>{pill(t, s, sk, 11)}</div>'
        for k, x, s, sk in [('jyg', 'Form + email receiving · sync OK', 'Healthy', 'success'), ('tf', 'Form + email receiving · sync OK', 'Healthy', 'success'),
                            ('uet', 'Email backup silent 2 days · site sync failing', 'Check', 'danger')]), 18)
    main_ = (f'<main class="scroll" style="flex: 1; min-width: 0; overflow-y: auto; padding: 24px 28px">'
             f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 18px"><div style="flex: 1">{h(t, "Lead dashboard", 22, "h1")}{sub(t, "Tonight’s shift · live")}</div>'
             f'{seg(t, ["Tonight", "This week", "This month"], "Tonight")}{select(t, "", "", "All websites", "180px")}{btn(t, "Export", "s", "download")}</div>'
             f'{kpis}<div style="display: flex; gap: 16px; margin-top: 16px; flex-wrap: wrap"><div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 16px">{bysrc}{reps}</div>'
             f'<div style="flex: 1 1 340px; display: flex; flex-direction: column; gap: 16px">{late}{health}</div></div></main>')
    return shell(t, 'Leads', main_, 'Connect · Lead dashboard', leads=True)


def m_lead_push():
    t = DARK
    acts = '<div style="display: flex; gap: 8px; margin-top: 10px">' + ''.join(f'<button style="flex: 1; height: 36px; border-radius: 12px; background: rgba(255,255,255,.16); color: #FFFFFF; font-size: 14px; font-weight: 600">{x}</button>' for x in ['Open lead', 'Call']) + '</div>'
    n = (f'<div style="margin: 0 10px 8px; padding: 12px 14px; border-radius: 20px; background: rgba(40,44,58,.72); color: #FFFFFF">'
         f'<div style="display: flex; align-items: center; gap: 8px; font-size: 12px; color: rgba(255,255,255,.75)">{logo(18, False)}<span style="flex: 1; font-weight: 600">CONNECT · LEADS</span><span>now</span></div>'
         f'<div style="font-size: 15px; font-weight: 700; margin-top: 6px">New lead · Junkyard Gold</div><div style="font-size: 14px; line-height: 19px; color: rgba(255,255,255,.88)">Sarah Collins (OH) · 2015 Honda Accord transmission. Reply within 15 min.</div>{acts}</div>')
    n2 = (f'<div style="margin: 0 10px 8px; padding: 12px 14px; border-radius: 20px; background: rgba(40,44,58,.72); color: #FFFFFF">'
          f'<div style="display: flex; align-items: center; gap: 8px; font-size: 12px; color: rgba(255,255,255,.75)">{logo(18, False)}<span style="flex: 1; font-weight: 600">CONNECT · LEADS</span><span>9m ago</span></div>'
          f'<div style="font-size: 15px; font-weight: 700; margin-top: 6px">5 min left to reply</div><div style="font-size: 14px; line-height: 19px; color: rgba(255,255,255,.88)">Robert Hayes · Ram 1500 engine will move to the next person at 8:57 PM.</div></div>')
    inner = (f'<div style="text-align: center; color: #FFFFFF; padding: 30px 0 34px"><div style="font-size: 17px; font-weight: 600; opacity: .85">Tuesday, 24 November</div>'
             f'<div class="tnum" style="font-size: 84px; line-height: 92px; font-weight: 700">9:31</div></div>{n}{n2}')
    body = (f'<div style="width: {W}px; height: {HH}px; display: flex; flex-direction: column; padding-top: 44px; background: linear-gradient(160deg,#2C2870 0%,#3D2756 50%,#4C2F25 100%); font-family: {FONT}; overflow: hidden">{inner}</div>')
    return page('Connect mobile · New lead notification', body, state_css(t), '{"$preview":{"width":%d,"height":%d}}' % (W, HH))


def m_lead():
    t = T
    hdr = (f'<header style="display: flex; align-items: center; gap: 6px; padding: 4px 8px 8px; background: {t["surface"]}">{back(t)}<span class="tnum" style="flex: 1; font-family: {MONO}; font-size: 13px; color: {t["text2"]}">LD-2041</span>{mib(t, "more", "More")}</header>')
    kv = lambda k, v: f'<div style="display: flex; padding: 10px 0; border-bottom: 1px solid {t["border"]}; font-size: 14px"><span style="width: 96px; color: {t["text2"]}">{k}</span><span style="flex: 1; font-weight: 500">{v}</span></div>'
    statuses = ''.join(f'<button class="chip{" chip-on" if s == "Contacted" else ""}" style="height: 36px; padding: 0 14px; font-size: 14px">{s}</button>' for s in LSTAT)
    body = (f'<div class="scroll" style="flex: 1; overflow-y: auto; padding: 4px 18px 16px; background: {t["surface"]}">'
            f'<div style="display: flex; align-items: center; gap: 12px">{site_badge("jyg", 44)}<div><h1 style="margin: 0; font-size: 22px; line-height: 28px; font-weight: 800">Sarah Collins</h1><div style="font-size: 13px; color: {t["text2"]}">Junkyard Gold · 9:31 PM</div></div></div>'
            f'<div style="display: flex; gap: 8px; margin: 12px 0 4px">{sla(t, "soon", "6 min left")}{lstat(t, "New")}</div>'
            + kv('Part', 'Transmission · automatic') + kv('Vehicle', '2015 Honda Accord · 2.4L') + kv('Location', 'Columbus, OH · 11:01 AM EST') + kv('Phone', '<a href="#">[phone]</a>')
            + kv('Note', '“Car is at a shop, can they install?”')
            + f'<div style="font-size: 15px; font-weight: 700; margin: 18px 0 10px">Update response</div><div style="display: flex; flex-wrap: wrap; gap: 8px">{statuses}</div>'
            f'<label class="sr" for="mln">Note</label><textarea id="mln" class="field" rows="3" placeholder="What did the customer say?" style="width: 100%; margin-top: 12px; padding: 10px 12px; font-size: 15px; line-height: 21px; resize: none">Spoke to Sarah. Sending quote by email, she’ll confirm with the shop.</textarea></div>')
    foot = (f'<div style="display: flex; gap: 10px; padding: 10px 16px 30px; background: {t["surface"]}; border-top: 1px solid {t["border"]}">{btn(t, "Call", "s", "phone", hgt=48, fs=15, extra="flex: 1")}{btn(t, "Save update", "p", "check", hgt=48, fs=15, extra="flex: 1.6")}</div>')
    return mphone(t, hdr + body + foot, 'Connect mobile · Lead detail')


SCREENS = [('LeadsInbox', leads_inbox, 'Leads · inbox + detail', 1440, 900, True), ('LeadSources', lead_sources, 'Leads · sources setup (admin)', 1440, 900, True),
           ('LeadsDashboard', lead_dashboard, 'Leads · admin dashboard', 1440, 900, True), ('MLeadPush', m_lead_push, 'Mobile · New lead push', 393, 852, False),
           ('MLead', m_lead, 'Mobile · Lead detail', 393, 852, False)]

if __name__ == '__main__':
    import sys
    for n, f, *_ in SCREENS:
        open(f'{sys.argv[1]}/{n}.dc.html', 'w').write(f())

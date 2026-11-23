from kit import *

T = LIGHT
NAV = [('My account', [('Profile', 'users'), ('Notifications', 'bell'), ('Appearance', 'smile')]),
       ('Organisation', [('General', 'building'), ('Members', 'users'), ('Roles & permissions', 'tasks')]),
       ('Security', [('Security & SSO', 'alert'), ('Audit log', 'list')]),
       ('Integrations', [('Apps & integrations', 'apps'), ('Lead sources', 'target'), ('API & webhooks', 'code')]),
       ('Billing', [('Plan & billing', 'file')])]


def settings(active, title, subtitle, content, actions='', extra=''):
    t = T
    nav = ''
    for g, items in NAV:
        nav += f'<div style="padding: 16px 10px 4px; font-size: 11px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: {t["text2"]}">{g}</div>'
        for n, i in items:
            on = n == active
            nav += (f'<a href="#" class="row{" row-on" if on else ""}" {"aria-current=" + chr(34) + "page" + chr(34) if on else ""} style="gap: 10px; height: 34px; padding: 0 10px; text-decoration: none; color: {t["brandText"] if on else t["text"]}; font-size: 14px; font-weight: {700 if on else 500}">'
                    f'{ic(i, 16, t["brandText"] if on else t["text2"])}{n}</a>')
    side = (f'<nav aria-label="Settings" class="convlist scroll" style="width: 250px; flex: 0 0 250px; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; padding: 14px 10px; overflow-y: auto">'
            f'<div style="padding: 2px 10px 4px">{h(t, "Settings", 18)}</div>'
            f'<div style="margin: 8px 0 0; padding: 0 2px"><label class="sr" for="ss">Search settings</label><input id="ss" class="field" placeholder="Search settings" style="width: 100%; height: 34px; padding: 0 10px; font-size: 13px; background: {t["well"]}"></div>{nav}</nav>')
    main_ = (f'<main class="scroll" style="flex: 1; min-width: 0; overflow-y: auto; padding: 24px 32px 40px">'
             f'<div style="max-width: 980px"><div style="display: flex; align-items: flex-end; gap: 10px; margin-bottom: 20px"><div style="flex: 1">{h(t, title, 22, "h1")}{sub(t, subtitle)}</div>{actions}</div>'
             f'<div style="display: flex; flex-direction: column; gap: 16px">{content}</div></div></main>')
    return shell(t, 'None', f'<div style="flex: 1; min-width: 0; display: flex; gap: 12px; padding: 12px 0 12px 12px">{side}{main_}</div>{extra}', f'Connect · Settings · {active}', leads=True)


def srow(label, desc, ctrl, last=False):
    t = T
    return (f'<div style="display: flex; align-items: center; gap: 16px; padding: 14px 0; {"" if last else "border-bottom: 1px solid " + t["border"]}">'
            f'<div style="flex: 1; min-width: 0"><div style="font-size: 14px; font-weight: 600">{label}</div>' + (f'<div style="font-size: 13px; color: {t["text2"]}; margin-top: 2px">{desc}</div>' if desc else '') + f'</div>{ctrl}</div>')


def sec(title, inner, desc='', right=''):
    t = T
    return card(t, f'<div style="display: flex; align-items: flex-start; gap: 10px; margin-bottom: 6px"><div style="flex: 1">{h(t, title, 16)}{sub(t, desc) if desc else ""}</div>{right}</div>{inner}', 22)


def notifications():
    t = T
    types = [('Direct messages', 'New DMs and group messages', True), ('Mentions', '@you, @here and @channel', True), ('Thread replies', 'Only threads you follow', True),
             ('Task assigned to me', '', True), ('Task due soon', '1 hour before the due time', True), ('Task overdue', 'Once, at 10:00 AM the next day', False)]
    tt = ''.join(srow(a, b, f'<div style="display: flex; gap: 22px">{toggle(t, c, a + " desktop")}{toggle(t, c and a != "Task overdue", a + " mobile")}{toggle(t, a in ("Mentions", "Task overdue"), a + " email")}</div>', i == len(types) - 1) for i, (a, b, c) in enumerate(types))
    head = f'<div style="display: flex; justify-content: flex-end; gap: 22px; font-size: 11px; font-weight: 700; color: {t["text2"]}; text-transform: uppercase; letter-spacing: .04em; padding-top: 6px"><span style="width: 36px; text-align: center">Desk.</span><span style="width: 36px; text-align: center">Mobile</span><span style="width: 36px; text-align: center">Email</span></div>'
    kw = ''.join(f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 6px 0 10px; border-radius: 999px; background: {t["tint"]}; color: {t["brandText"]}; font-size: 13px; font-weight: 600">{k}<button aria-label="Remove keyword {k}" style="display: flex">{ic("x", 13, "currentColor", 2)}</button></span>' for k in ['outage', 'refund', 'Acme', 'GST'])
    days = ''.join(f'<div style="display: flex; align-items: center; gap: 12px; padding: 6px 0">{checkbox(t, d not in ("Sat", "Sun"), "")}<span style="width: 40px; font-size: 13px; font-weight: 600">{d}</span>'
                   f'<span class="tnum" style="font-size: 13px; padding: 6px 10px; border-radius: 8px; border: 1px solid {t["border2"]}; {"color: " + t["muted"] if d in ("Sat", "Sun") else ""}">{"Off all day" if d in ("Sat", "Sun") else "9:30 AM – 7:00 PM"}</span></div>'
                   for d in ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])

    def dev(icon, name, kind, last, status, k):
        return (f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid {t["border"]}">'
                f'<span style="width: 36px; height: 36px; border-radius: 10px; background: {t["hover"]}; display: flex; align-items: center; justify-content: center">{ic(icon, 18, t["text2"])}</span>'
                f'<span style="flex: 1; display: flex; flex-direction: column"><span style="font-size: 14px; font-weight: 600">{name} <span style="font-weight: 400; color: {t["text2"]}">· {kind}</span></span><span class="tnum" style="font-size: 12px; color: {t["muted"]}">Last delivered {last}</span></span>'
                f'{pill(t, status, k)}{btn(t, "Send test", "s", "send", hgt=30, fs=12)}</div>')
    health = (dev('phone', 'Pixel 8', 'Android', '2 min ago', 'Healthy', 'success') + dev('monitor', 'MacBook', 'Desktop', '18 min ago · avg 4s', 'Delayed', 'warning')
              + dev('apps', 'Chrome', 'Web', '3 days ago', 'Not receiving', 'danger')
              + f'<div style="display: flex; gap: 10px; margin-top: 12px; padding: 12px; border-radius: 10px; background: {t["dangerTint"]}; color: {t["danger"]}; font-size: 13px">{ic("alert", 17, t["danger"], 2)}'
                f'<span style="flex: 1">Chrome notifications are blocked for app.jdconnect.in. Allow them in the browser’s site settings, then send a test.</span><a href="#" style="font-weight: 700; color: {t["danger"]}">How to fix</a></div>')
    content = (sec('Notify me about', head + tt, 'Choose where each type reaches you.')
               + sec('Keyword alerts', f'<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px">{kw}<button class="chip" style="height: 28px; padding: 0 10px; font-size: 13px">{ic("plus", 13)}Add keyword</button></div>', 'Get notified when these words appear in any channel you’re in.')
               + f'<div style="display: flex; gap: 16px">'
               + sec('Do not disturb schedule', days + srow('Allow urgent messages through', 'Messages marked urgent by your manager', toggle(t, True, 'urgent'), True), 'Outside these hours notifications are paused (IST).').replace('<section', '<section style="flex: 1"', 1).replace('style="flex: 1" style="', 'style="flex: 1; ', 1)
               + sec('Delivery', srow('Hold mobile notifications while I’m active on desktop', '', toggle(t, True, 'hold'))
                     + srow('Mobile sound and vibration', 'Only for DMs and mentions', toggle(t, True, 'sound'))
                     + srow('Email me a summary of missed mentions', 'If unread for 2 hours', toggle(t, False, 'missed'), True)).replace('<section', '<section style="flex: 1"', 1).replace('style="flex: 1" style="', 'style="flex: 1; ', 1)
               + '</div>'
               + sec('Notification health', health, 'We check delivery to each of your devices every hour.', btn(t, 'Test all devices', 's', 'send')))
    return settings('Notifications', 'Notifications', 'Personal settings · apply to you only', content)


def appearance():
    t = T
    def theme(name, bg, sf, on):
        return (f'<button aria-pressed="{"true" if on else "false"}" style="flex: 1; display: flex; flex-direction: column; gap: 10px; text-align: left">'
                f'<span style="height: 110px; border-radius: 12px; background: {bg}; box-shadow: inset 0 0 0 {2 if on else 1}px {t["brand"] if on else t["border"]}; padding: 12px; display: flex; gap: 8px">'
                f'<span style="width: 18px; border-radius: 6px; background: {sf}"></span><span style="flex: 1; border-radius: 8px; background: {sf}; padding: 10px; display: flex; flex-direction: column; gap: 6px">'
                f'<span style="height: 6px; width: 60%; border-radius: 3px; background: #9CA3AF"></span><span style="height: 14px; width: 70%; border-radius: 6px; background: #5B4FE9; align-self: flex-end"></span><span style="height: 14px; width: 55%; border-radius: 6px; border: 1px solid #9CA3AF; opacity: .6"></span></span></span>'
                f'<span style="display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600"><span style="width: 16px; height: 16px; border-radius: 50%; box-shadow: inset 0 0 0 {5 if on else 1.5}px {t["brand"] if on else t["border2"]}"></span>{name}</span></button>')
    sys_ = (f'<button aria-pressed="false" style="flex: 1; display: flex; flex-direction: column; gap: 10px; text-align: left"><span style="height: 110px; border-radius: 12px; box-shadow: inset 0 0 0 1px {t["border"]}; background: linear-gradient(115deg, #F4F6FA 50%, #0F1218 50%)"></span>'
            f'<span style="display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600"><span style="width: 16px; height: 16px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px {t["border2"]}"></span>System</span></button>')
    accents = ''.join(f'<button aria-label="Accent {n}" aria-pressed="{"true" if on else "false"}" style="width: 36px; height: 36px; border-radius: 50%; background: {c}; {("box-shadow: 0 0 0 2px #FFFFFF, 0 0 0 4px " + c) if on else ""}"></button>'
                      for n, c, on in [('Indigo', '#5B4FE9', True), ('Teal', '#0F766E', False), ('Blue', '#1D4ED8', False), ('Rose', '#BE185D', False), ('Orange', '#C2410C', False), ('Slate', '#334155', False)])
    langs = ''.join(f'<button class="chip{" chip-on" if on else ""}" style="height: 34px; padding: 0 14px; font-size: 14px">{x}</button>' for x, on in [('English', True), ('हिन्दी', False), ('தமிழ்', False), ('বাংলা', False), ('తెలుగు', False), ('मराठी', False), ('More…', False)])
    content = (sec('Theme', f'<div style="display: flex; gap: 16px; margin-top: 12px">{theme("Light", "#F4F6FA", "#FFFFFF", True)}{theme("Dark", "#0F1218", "#171B23", False)}{sys_}</div>')
               + sec('Density', f'<div style="margin-top: 10px">{seg(t, ["Comfortable", "Compact"], "Comfortable", 38)}</div>', 'Compact fits about 30% more messages on screen.')
               + sec('Accent colour', f'<div style="display: flex; gap: 14px; margin-top: 12px">{accents}</div>', 'Your organisation’s brand colour is used for buttons; the accent changes highlights for you only.')
               + sec('Text size', f'<div style="display: flex; align-items: center; gap: 14px; margin-top: 12px"><span style="font-size: 12px">A</span>'
                     f'<input type="range" aria-label="Text size" min="12" max="18" value="14" style="flex: 1; accent-color: {t["brand"]}"><span style="font-size: 18px; font-weight: 700">A</span><span class="tnum" style="font-size: 13px; color: {t["text2"]}; width: 60px">14 px</span></div>')
               + sec('Language', f'<div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px">{langs}</div>', 'Interface language. Messages are never translated without asking.')
               + sec('Time & date', srow('Time zone', '', select(t, 'tz', '', 'Asia/Kolkata (IST, UTC+5:30)', '300px')) + srow('Clock', '', seg(t, ['12-hour', '24-hour'], '12-hour')) + srow('Week starts on', '', seg(t, ['Monday', 'Sunday'], 'Monday'), True)))
    return settings('Appearance', 'Appearance', 'Personal settings · apply to this account on every device', content)


def members():
    t = T
    rows = [('priya', 'priya@jdfusion.in', 'Admin', 'Product', 'Active now', 'Active'), ('ravi', 'ravi.kumar@jdfusion.in', 'Member', 'Product · Frontend', '2 min ago', 'Active'),
            ('ananya', 'ananya@jdfusion.in', 'Member', 'Design', '1 h ago', 'Active'), ('meera', 'meera@jdfusion.in', 'Manager', 'Engineering', 'Today', 'Active'),
            ('karan', 'karan@jdfusion.in', 'Member', 'Engineering', 'Yesterday', 'Active'), ('neha', 'neha@jdfusion.in', 'Member', 'Finance', '12 days ago', 'Inactive'),
            ('vikram', 'vikram@acme.in', 'Guest', '—', '3 days ago', 'Active'), ('sneha', 'sneha@jdfusion.in', 'Member', 'Engineering', '—', 'Invited')]
    rk = {'Admin': 'brand', 'Manager': 'info', 'Member': 'neutral', 'Guest': 'warning'}
    sk = {'Active': 'success', 'Inactive': 'neutral', 'Invited': 'warning'}
    trs = [[checkbox(t, k == 'neha', ''), person(t, k, 28), f'<span style="color: {t["text2"]}">{e}</span>', pill(t, r, rk[r]), d, f'<span class="tnum" style="color: {t["text2"]}">{la}</span>', pill(t, s, sk[s]),
            f'<button class="ib" aria-label="More for {PEOPLE[k][0]}" style="width: 28px; height: 28px">{ic("more", 16)}</button>'] for k, e, r, d, la, s in rows]
    filters = (f'<div style="display: flex; gap: 8px; align-items: center; margin-bottom: 14px"><div style="position: relative; flex: 0 0 280px; display: flex; align-items: center"><span style="position: absolute; left: 10px; display: flex; color: {t["muted"]}">{ic("search", 15)}</span>'
               f'<label class="sr" for="ms">Search members</label><input id="ms" class="field" placeholder="Search name or email" style="width: 100%; height: 36px; padding: 0 10px 0 32px; font-size: 13px"></div>'
               + ''.join(f'<button class="chip" style="height: 34px; padding: 0 10px 0 12px; font-size: 13px">{x}{ic("down", 14, "currentColor", 2)}</button>' for x in ['Role', 'Department', 'Status'])
               + f'<span style="flex: 1"></span><span class="tnum" style="font-size: 13px; color: {t["text2"]}">57 members · 42 active this month</span></div>')
    bulk = (f'<div role="toolbar" aria-label="Bulk actions" style="display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 10px; background: {t["tint"]}; margin-bottom: 10px; font-size: 13px; font-weight: 600; color: {t["brandText"]}">'
            f'1 selected<span style="flex: 1"></span>{btn(t, "Change role", "s", hgt=28, fs=12)}{btn(t, "Move department", "s", hgt=28, fs=12)}{btn(t, "Deactivate", "s", hgt=28, fs=12)}</div>')
    tbl = card(t, filters + bulk + table(t, ['', 'Name', 'Email', 'Role', 'Department', 'Last active', 'Status', ''], trs, ['32px', '', '', '', '', '', '', '40px'], True), 18)
    lab = lambda s: f'<div style="font-size: 12px; font-weight: 700; color: {t["text2"]}; text-transform: uppercase; letter-spacing: .04em; margin: 18px 0 8px">{s}</div>'
    drawer = (f'<aside role="dialog" aria-label="Neha Gupta" style="position: absolute; top: 0; right: 0; bottom: 0; width: 440px; background: {t["surface"]}; border-left: 1px solid {t["border"]}; box-shadow: {t["shadow"]}; display: flex; flex-direction: column">'
              f'<div style="display: flex; align-items: center; padding: 14px 16px 14px 24px; border-bottom: 1px solid {t["border"]}"><strong style="flex: 1; font-size: 15px">Member details</strong>{ibtn(t, "x", "Close")}</div>'
              f'<div class="scroll" style="flex: 1; overflow-y: auto; padding: 20px 24px">'
              f'<div style="display: flex; align-items: center; gap: 14px">{avatar(t, "neha", 56, "offline")}<div><div style="font-size: 18px; font-weight: 700">Neha Gupta</div><div style="font-size: 13px; color: {t["text2"]}">Accounts Lead · neha@jdfusion.in</div></div></div>'
              f'<div style="display: flex; gap: 8px; margin-top: 14px">{pill(t, "Inactive 12 days", "neutral")}{pill(t, "Not billed this month", "success")}</div>'
              + lab('Access') + f'<div style="display: flex; flex-direction: column; gap: 12px">{select(t, "dr", "Role", "Member")}{select(t, "dd", "Department", "Finance")}{select(t, "dm", "Reports to", "Meera Joshi")}</div>'
              + lab('Activity') + ''.join(f'<div style="display: flex; justify-content: space-between; font-size: 13px; padding: 6px 0; border-bottom: 1px solid {t["border"]}"><span style="color: {t["text2"]}">{a}</span><span class="tnum" style="font-weight: 600">{b}</span></div>'
                                          for a, b in [('Joined', '4 Mar 2026'), ('Last active', '11 Nov, 6:40 PM'), ('Devices', 'Android, Web'), ('Channels', '9'), ('Open tasks', '3')])
              + lab('Security') + f'<div style="display: flex; gap: 8px; flex-wrap: wrap">{btn(t, "Reset 2FA", "s")}{btn(t, "Sign out of all devices", "s")}</div>'
              + f'</div><div style="display: flex; gap: 8px; padding: 14px 24px; border-top: 1px solid {t["border"]}">{btn(t, "Deactivate", "d")}<span style="flex: 1"></span>{btn(t, "Cancel", "g")}{btn(t, "Save", "p")}</div></aside>')
    return settings('Members', 'Members', 'Manage who’s in JD Fusion', tbl, btn(t, 'Export CSV', 's', 'download') + btn(t, 'Invite people', 'p', 'userplus'), extra=drawer)


def roles():
    t = T
    rl = ['Owner', 'Admin', 'Manager', 'Member', 'Guest', 'Client']
    perms = [('Create public channels', 'YYYYNN'), ('Create private channels', 'YYYYYN'), ('Invite members', 'YYYNNN'), ('Invite guests', 'YYYYNN'),
             ('Assign tasks to anyone', 'YYNNNN'), ('Assign tasks to direct reports', 'YYYNNN'), ('Create projects', 'YYYYNN'), ('View manager dashboard', 'YYYNNN'),
             ('Manage apps & integrations', 'YYNNNN'), ('Export data', 'YNNNNN'), ('Manage billing', 'YNNNNN'), ('Delete organisation', 'YNNNNN')]
    def cell(v, locked):
        if v == 'Y':
            return f'<span role="img" aria-label="Allowed" style="width: 22px; height: 22px; border-radius: 6px; background: {t["brand"] if not locked else t["border2"]}; display: inline-flex; align-items: center; justify-content: center">{ic("check", 14, "#FFFFFF", 3)}</span>'
        return f'<span role="img" aria-label="Not allowed" style="width: 22px; height: 22px; border-radius: 6px; box-shadow: inset 0 0 0 1.5px {t["border2"]}; display: inline-block"></span>'
    th = ''.join(f'<th scope="col" style="padding: 10px 8px; font-size: 12px; font-weight: 700; color: {t["text"] if r == "Manager" else t["text2"]}; text-align: center; border-bottom: 1px solid {t["border"]}; {"background: " + t["tint"] if r == "Manager" else ""}">{r}</th>' for r in rl)
    trs = ''.join(f'<tr><th scope="row" style="text-align: left; padding: 10px 14px; font-size: 13px; font-weight: 500; border-bottom: 1px solid {t["border"]}">{p}</th>'
                  + ''.join(f'<td style="text-align: center; padding: 8px; border-bottom: 1px solid {t["border"]}; {"background: " + t["tint"] if j == 2 else ""}">{cell(v, j == 0)}</td>' for j, v in enumerate(vs)) + '</tr>' for p, vs in perms)
    matrix = card(t, f'<div style="display: flex; align-items: center; margin-bottom: 10px">{h(t, "Permission matrix", 16)}<span style="flex: 1"></span><span style="font-size: 12px; color: {t["muted"]}">Owner permissions are fixed</span></div>'
                     f'<div style="overflow-x: auto"><table style="width: 100%; border-collapse: collapse"><thead><tr><th scope="col" style="text-align: left; padding: 10px 14px; font-size: 12px; color: {t["text2"]}; border-bottom: 1px solid {t["border"]}">Permission</th>{th}</tr></thead><tbody>{trs}</tbody></table></div>', 20)
    lst = card(t, h(t, 'Roles', 16, mb=10) + ''.join(
        f'<button class="row{" row-on" if r == "Manager" else ""}" style="gap: 10px; padding: 10px; flex-direction: column; align-items: flex-start"><span style="display: flex; width: 100%; align-items: center; gap: 8px"><strong style="font-size: 14px; flex: 1">{r}</strong><span class="tnum" style="font-size: 12px; color: {t["muted"]}">{n}</span></span>'
        f'<span style="font-size: 12px; color: {t["text2"]}; text-align: left">{d}</span></button>'
        for r, n, d in [('Owner', '1', 'Full control, billing and deletion'), ('Admin', '3', 'Manages members, apps and security'), ('Manager', '6', 'Assigns work to their reports, sees dashboard'),
                        ('Member', '39', 'Chats, creates tasks and projects'), ('Guest', '5', 'Only channels they’re invited to'), ('Client', '3', 'External; sees shared projects read-only + comments')])
        + f'<button class="row" style="gap: 8px; height: 36px; padding: 0 10px; color: {t["brandText"]}; font-size: 13px; font-weight: 700">{ic("plus", 15, t["brandText"], 2)}Custom role</button>', 14)
    return settings('Roles & permissions', 'Roles & permissions', 'Control what each role can do across JD Fusion',
                    f'<div style="display: flex; gap: 16px; align-items: flex-start"><div style="flex: 0 0 280px">{lst}</div><div style="flex: 1; min-width: 0">{matrix}</div></div>', btn(t, 'Save changes', 'p'))


def security():
    t = T
    sso = (f'<div style="display: flex; gap: 14px; align-items: center; padding: 14px; border-radius: 12px; border: 1px solid {t["border"]}; margin-top: 10px">'
           f'<span style="width: 40px; height: 40px; border-radius: 10px; background: {t["hover"]}; display: flex; align-items: center; justify-content: center">{ic("building", 19, t["text2"])}</span>'
           f'<div style="flex: 1"><div style="font-size: 14px; font-weight: 600">SAML 2.0 · Microsoft Entra ID</div><div style="font-size: 12px; color: {t["text2"]}">Verified domain jdfusion.in · Last sign-in 4 min ago</div></div>'
           f'{pill(t, "Connected", "success")}{btn(t, "Configure", "s")}</div>'
           f'<div style="display: flex; gap: 10px; margin-top: 10px">{btn(t, "Add OIDC provider", "g", "plus")}{btn(t, "Download SP metadata", "g", "download")}</div>')
    ips = ''.join(f'<span class="tnum" style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 6px 0 10px; border-radius: 8px; background: {t["hover"]}; font-family: {MONO}; font-size: 12px">{x}<button aria-label="Remove {x}" style="display: flex">{ic("x", 12, "currentColor", 2)}</button></span>' for x in ['103.21.58.0/24', '49.36.112.14', '182.70.0.0/16'])
    audit = [('priya', 'Changed role', 'Ravi Kumar → Manager', '103.21.58.12', '23 Nov, 10:41 AM'), ('amit', 'Enabled 2FA enforcement', 'Organisation', '49.36.112.14', '23 Nov, 9:02 AM'),
             ('meera', 'Exported data', '#support-escalations', '103.21.58.40', '22 Nov, 6:15 PM'), ('karan', 'Created API key', 'ci-deploy-bot', '182.70.4.9', '22 Nov, 3:30 PM'),
             ('priya', 'Removed member', 'temp.contractor@gmail.com', '103.21.58.12', '21 Nov, 11:08 AM')]
    at = table(t, ['Actor', 'Action', 'Target', 'IP address', 'Time'], [[person(t, a, 22), f'<strong style="font-weight: 600">{b}</strong>', c, f'<span class="tnum" style="font-family: {MONO}; font-size: 12px">{d}</span>', f'<span class="tnum" style="color: {t["text2"]}">{e}</span>'] for a, b, c, d, e in audit], dense=True)
    afil = (f'<div style="display: flex; gap: 8px; margin: 10px 0 12px">' + ''.join(f'<button class="chip" style="height: 32px; padding: 0 10px 0 12px; font-size: 13px">{x}{ic("down", 14, "currentColor", 2)}</button>' for x in ['Actor', 'Action type', 'Last 7 days'])
            + f'<span style="flex: 1"></span>{btn(t, "Export CSV", "s", "download", hgt=32)}</div>')
    content = (f'<div style="display: flex; gap: 16px">'
               + sec('Two-factor authentication', srow('Require 2FA for everyone', '7 members haven’t set it up yet · <a href="#">Remind them</a>', toggle(t, True, '2fa')) + srow('Allowed methods', '', '<span style="font-size: 13px; font-weight: 600">Authenticator app, passkey</span>', True)).replace('<section style="', '<section style="flex: 1; ', 1)
               + sec('Sessions', srow('Session timeout', 'Sign out after inactivity', select(t, 'st', '', '14 days', '140px')) + srow('Desktop & mobile', 'Stay signed in on trusted devices', toggle(t, True, 'trusted'), True)).replace('<section style="', '<section style="flex: 1; ', 1)
               + '</div>'
               + sec('Single sign-on', sso, 'Members sign in through your identity provider.')
               + f'<div style="display: flex; gap: 16px">'
               + sec('Allowed IP ranges', f'<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px">{ips}<button class="chip" style="height: 28px; padding: 0 10px; font-size: 12px">{ic("plus", 13)}Add range</button></div>'
                     + f'<div style="font-size: 12px; color: {t["muted"]}; margin-top: 10px">Applies to web and desktop. Mobile uses device trust instead.</div>', 'Off for guests').replace('<section style="', '<section style="flex: 1; ', 1)
               + sec('File downloads', srow('Allow downloads on mobile', '', toggle(t, False, 'mdl')) + srow('Allow downloads for guests', '', toggle(t, False, 'gdl')) + srow('Watermark previews with viewer email', '', toggle(t, True, 'wm'), True)).replace('<section style="', '<section style="flex: 1; ', 1)
               + '</div>'
               + sec('Audit log', afil + at, 'Every admin and security-relevant action, kept for 1 year.'))
    return settings('Security & SSO', 'Security', 'Organisation-wide · admins only', content)


def integrations():
    t = T
    tabs = ''.join(f'<button class="tab{" tab-on" if on else ""}" role="tab" aria-selected="{"true" if on else "false"}" style="height: 40px; font-size: 14px">{l}{(" " + count(t, n, "brand")) if n else ""}</button>' for l, n, on in [('Installed', '4', False), ('Directory', '', True), ('Build your own', '', False)])
    def app(name, desc, col, letter, state):
        b = {'installed': pill(t, ic('check', 11, 'currentColor', 3) + 'Installed', 'success', 11), 'add': btn(t, 'Add', 's', 'plus', hgt=30, fs=12), 'new': btn(t, 'Add', 's', 'plus', hgt=30, fs=12)}[state]
        return (f'<article style="padding: 16px; border-radius: 14px; border: 1px solid {t["border"]}; background: {t["surface"]}; display: flex; flex-direction: column; gap: 10px">'
                f'<div style="display: flex; align-items: center; gap: 10px"><span aria-hidden="true" style="width: 40px; height: 40px; border-radius: 11px; background: {col}; color: #FFFFFF; font-weight: 800; display: flex; align-items: center; justify-content: center">{letter}</span>'
                f'<strong style="flex: 1; font-size: 15px">{name}</strong>{pill(t, "New", "brand", 11) if state == "new" else ""}</div>'
                f'<p style="margin: 0; font-size: 13px; line-height: 19px; color: {t["text2"]}; flex: 1">{desc}</p><div style="display: flex; justify-content: flex-end">{b}</div></article>')
    grid = (f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px">'
            + app('Google Drive', 'Share files with live previews and access checks.', '#1A73E8', 'G', 'installed')
            + app('GitHub', 'PR, issue and build updates in channels; create tasks from issues.', '#24292F', 'GH', 'installed')
            + app('Razorpay', 'Payment, refund and settlement alerts to #finance.', '#0B72E7', 'R', 'add')
            + app('RSS', 'Post new items from any feed into a channel.', '#F26522', 'RSS', 'add')
            + app('JD CRM', 'Lead and order updates; create follow-up tasks from deals.', '#5B4FE9', 'JD', 'new')
            + app('Webhooks', 'Send and receive events to connect anything.', '#141824', '{ }', 'installed') + '</div>')
    health = sec('Integration health', ''.join(
        f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 0; border-bottom: 1px solid {t["border"]}">{ic(i, 18, c)}<span style="flex: 1; min-width: 0"><span style="display: block; font-size: 14px; font-weight: 600">{a}</span><span style="font-size: 12px; color: {t["text2"]}">{b}</span></span>{pill(t, s, k)}{btn(t, x, "s", hgt=30, fs=12)}</div>'
        for i, c, a, b, s, k, x in [('alert', t['danger'], 'Webhook · deploy-alerts → #releases', '14 failures in 24h · last error 401 Unauthorized', 'Failing', 'danger', 'View logs'),
                                     ('clock', t['warning'], 'Google Drive · Priya’s connection', 'Token expired 2 days ago · 3 channels affected', 'Expired', 'warning', 'Reconnect'),
                                     ('circlecheck', t['success'], 'GitHub · jd-fusion org', '1,204 events this week', 'Healthy', 'success', 'Manage')]), 'Checked every 15 minutes.', pill(t, '2 need attention', 'danger'))
    search = (f'<div style="display: flex; gap: 8px; margin-bottom: 14px"><div style="position: relative; flex: 1; display: flex; align-items: center"><span style="position: absolute; left: 10px; display: flex; color: {t["muted"]}">{ic("search", 15)}</span>'
              f'<label class="sr" for="is">Search apps</label><input id="is" class="field" placeholder="Search apps" style="width: 100%; height: 38px; padding: 0 10px 0 32px; font-size: 13px"></div>'
              + ''.join(f'<button class="chip{" chip-on" if on else ""}" style="height: 38px; padding: 0 12px; font-size: 13px">{x}</button>' for x, on in [('All', True), ('Files', False), ('Developer', False), ('Finance', False), ('Sales', False)]) + '</div>')
    content = (f'<div role="tablist" style="display: flex; gap: 24px; border-bottom: 1px solid {t["border"]}; margin-top: -6px">{tabs}</div>' + health + card(t, search + grid, 18))
    return settings('Apps & integrations', 'Apps & integrations', 'Connect your tools to channels and tasks', content)


def build():
    t = T
    cp = lambda label, val, mono=True: (f'<div style="display: flex; flex-direction: column; gap: 6px; flex: 1; min-width: 0"><span style="font-size: 12px; font-weight: 700; color: {t["text2"]}">{label}</span>'
                                        f'<div style="display: flex; gap: 6px"><span style="flex: 1; min-width: 0; height: 36px; display: flex; align-items: center; padding: 0 10px; border-radius: 8px; background: {t["well"]}; border: 1px solid {t["border"]}; font-family: {MONO if mono else FONT}; font-size: 12px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{val}</span>'
                                        f'<button class="btn-s" aria-label="Copy {label}" style="width: 36px; height: 36px">{ic("file", 15)}</button></div></div>')
    hook = sec('Incoming webhook', f'<div style="display: flex; gap: 12px; margin-top: 12px">{select(t, "wc", "Post to channel", "#releases", "220px")}{field(t, "wn", "Name", "Deploy alerts", w="260px")}</div>'
               f'<div style="display: flex; gap: 12px; margin-top: 14px">{cp("Webhook URL", "https://hooks.jdconnect.in/in/nmb_7Fq2kP9xLw")}{cp("Signing secret", "whsec_••••••••••••••3kQ")}</div>'
               f'<div style="margin-top: 14px; font-size: 12px; font-weight: 700; color: {t["text2"]}; margin-bottom: 6px">Sample request</div>'
               + code_block(t, f'curl -X POST https://hooks.jdconnect.in/in/nmb_7Fq2kP9xLw \\\n  -H <span style="color: {t["success"]}">"Content-Type: application/json"</span> \\\n  -d <span style="color: {t["success"]}">\'{{"text":"Deploy #482 finished ✅","card":{{"status":"success"}}}}\'</span>'),
               'Post messages into a channel from any system.', btn(t, 'Send test message', 's', 'send', hgt=32))
    keys = table(t, ['Name', 'Scopes', 'Created', 'Last used', ''], [
        [f'<strong style="font-weight: 600">ci-deploy-bot</strong>', pill(t, 'messages:write', 'neutral', 11) + ' ' + pill(t, 'tasks:write', 'neutral', 11), '22 Nov · Karan', '<span class="tnum">4 min ago</span>', btn(t, 'Revoke', 'g', hgt=28, fs=12, extra=f'color: {t["danger"]}')],
        [f'<strong style="font-weight: 600">jd-crm-sync</strong>', pill(t, 'tasks:write', 'neutral', 11) + ' ' + pill(t, 'users:read', 'neutral', 11), '2 Oct · Amit', '<span class="tnum">1 h ago</span>', btn(t, 'Revoke', 'g', hgt=28, fs=12, extra=f'color: {t["danger"]}')],
        [f'<strong style="font-weight: 600">old-zapier</strong>', pill(t, 'admin', 'danger', 11), '3 Jun · Priya', f'<span class="tnum" style="color: {t["warning"]}">94 days ago</span>', btn(t, 'Revoke', 'g', hgt=28, fs=12, extra=f'color: {t["danger"]}')]], dense=True)
    api = sec('API keys', keys, 'Keys act as a bot user. Unused keys are flagged after 90 days.', btn(t, 'Create key', 'p', 'plus', hgt=32))
    steps = ''.join(f'<li style="display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: {700 if i == 2 else 600}; color: {t["text"] if i <= 2 else t["text2"]}"><span class="tnum" style="width: 22px; height: 22px; border-radius: 50%; font-size: 11px; display: flex; align-items: center; justify-content: center; '
                    + (f'background: {t["brand"]}; color: #FFFFFF' if i <= 2 else f'background: {t["hover"]}') + f'">{i+1 if i >= 2 else "✓"}</span>{s}</li>' for i, s in enumerate(['Website', 'Sign-in', 'Field mapping', 'Schedule', 'Output']))
    mapping = table(t, ['Field on page', 'Sample value', 'Maps to'], [
        [f'<span style="font-family: {MONO}; font-size: 12px">.order-id</span>', 'ORD-88214', select(t, '', '', 'Title', '160px')],
        [f'<span style="font-family: {MONO}; font-size: 12px">.status</span>', 'Shipped', select(t, '', '', 'Status', '160px')],
        [f'<span style="font-family: {MONO}; font-size: 12px">.eta</span>', '27 Nov', select(t, '', '', 'Due date', '160px')]], dense=True)
    wiz = sec('Website connector', f'<ol style="list-style: none; padding: 0; margin: 12px 0 16px; display: flex; gap: 20px">{steps}</ol>'
              f'<div style="display: flex; gap: 12px; margin-bottom: 12px">{field(t, "wu", "URL", "https://portal.vendor.in/orders", w="60%")}{select(t, "wa", "Auth type", "Username + password", "40%")}</div>'
              f'{mapping}<div style="display: flex; gap: 12px; margin-top: 14px; align-items: flex-end">{select(t, "wsch", "Schedule", "Every 30 minutes", "220px")}'
              f'<div style="display: flex; flex-direction: column; gap: 6px"><span style="font-size: 13px; font-weight: 600">Output</span>{seg(t, ["Card", "Widget", "Task"], "Task", 40)}</div><span style="flex: 1"></span>{btn(t, "Back", "g")}{btn(t, "Continue", "p")}</div>',
              'Pull data from a site that has no API and post it as cards, widgets or tasks.', pill(t, 'Beta', 'warning'))
    tabs = ''.join(f'<button class="tab{" tab-on" if on else ""}" role="tab" aria-selected="{"true" if on else "false"}" style="height: 40px; font-size: 14px">{l}</button>' for l, on in [('Installed', False), ('Directory', False), ('Build your own', True)])
    return settings('API & webhooks', 'Build your own', 'Webhooks and API keys',
                    f'<div role="tablist" style="display: flex; gap: 24px; border-bottom: 1px solid {t["border"]}; margin-top: -6px">{tabs}</div>' + hook + api)


def billing():
    t = T
    plan = card(t, f'<div style="display: flex; gap: 24px; align-items: center"><div style="flex: 1"><div style="display: flex; align-items: center; gap: 8px">{h(t, "Business", 20)}{pill(t, "Current plan", "brand")}</div>'
                   f'<div class="tnum" style="font-size: 14px; color: {t["text2"]}; margin-top: 4px"><strong style="font-size: 22px; color: {t["text"]}">₹149</strong> / active user / month · billed monthly · next invoice 1 Dec</div>'
                   f'<div style="display: flex; gap: 8px; margin-top: 14px">{btn(t, "Change plan", "s")}{btn(t, "Switch to yearly · save 2 months", "g")}</div></div>'
                   f'<div style="flex: 0 0 340px; padding: 16px; border-radius: 14px; background: {t["successTint"]}"><div style="font-size: 13px; font-weight: 700; color: {t["success"]}">You only pay for 42 of 57 members</div>'
                   f'<div role="img" aria-label="42 active of 57 members" style="display: flex; gap: 2px; height: 10px; margin: 10px 0 8px"><span style="width: 73.7%; background: {t["success"]}; border-radius: 4px 0 0 4px"></span><span style="flex: 1; background: {t["surface"]}; border-radius: 0 4px 4px 0"></span></div>'
                   f'<div class="tnum" style="font-size: 12px; color: {t["text"]}">This month so far: <strong>₹6,258</strong> + 18% GST = <strong>₹7,384</strong></div></div></div>', 22)
    tiers = [('Free', '₹0', 'Up to 10 users · 90-day history · 3 projects', False), ('Standard', '₹79', 'Unlimited history · tasks & boards · 10 apps', False),
             ('Business', '₹149', 'SSO, manager dashboard, approvals, audit log', True), ('Enterprise', 'Custom', 'Data residency, SLA, dedicated support', False)]
    comp = ''.join(f'<div style="padding: 16px; border-radius: 14px; border: {"2px solid " + t["brand"] if on else "1px solid " + t["border"]}; display: flex; flex-direction: column; gap: 8px">'
                   f'<strong style="font-size: 15px">{n}</strong><span class="tnum" style="font-size: 20px; font-weight: 700">{p}<span style="font-size: 12px; font-weight: 500; color: {t["text2"]}">{" /user/mo" if p.startswith("₹") and p != "₹0" else ""}</span></span>'
                   f'<span style="font-size: 12px; line-height: 18px; color: {t["text2"]}; flex: 1">{d}</span>'
                   + (pill(t, "Current", "brand") if on else btn(t, "Contact sales" if n == "Enterprise" else ("Downgrade" if n in ("Free", "Standard") else "Choose"), "s", hgt=30, fs=12)) + '</div>' for n, p, d, on in tiers)
    inv = table(t, ['Invoice', 'Period', 'Active users', 'Amount (incl. GST)', 'Status', ''], [
        [f'<span style="font-family: {MONO}; font-size: 12px">INV-2026-11</span>', 'Nov 2026', '<span class="tnum">44</span>', '<span class="tnum">₹7,736</span>', pill(t, 'Paid', 'success'), btn(t, 'GST invoice', 'g', 'download', hgt=28, fs=12)],
        [f'<span style="font-family: {MONO}; font-size: 12px">INV-2026-10</span>', 'Oct 2026', '<span class="tnum">41</span>', '<span class="tnum">₹7,208</span>', pill(t, 'Paid', 'success'), btn(t, 'GST invoice', 'g', 'download', hgt=28, fs=12)],
        [f'<span style="font-family: {MONO}; font-size: 12px">INV-2026-09</span>', 'Sep 2026', '<span class="tnum">38</span>', '<span class="tnum">₹6,681</span>', pill(t, 'Paid', 'success'), btn(t, 'GST invoice', 'g', 'download', hgt=28, fs=12)]], dense=True)
    pay = (f'<div style="display: flex; align-items: center; gap: 14px; margin-top: 10px"><span style="width: 48px; height: 32px; border-radius: 6px; background: #0B72E7; color: #FFFFFF; font-size: 11px; font-weight: 800; display: flex; align-items: center; justify-content: center">RZP</span>'
           f'<div style="flex: 1"><div style="font-size: 14px; font-weight: 600">UPI Autopay · amit@okhdfc</div><div style="font-size: 12px; color: {t["text2"]}">Via Razorpay · mandate up to ₹15,000/month</div></div>{btn(t, "Update", "s")}</div>'
           f'<div style="display: flex; gap: 12px; margin-top: 16px; padding-top: 14px; border-top: 1px solid {t["border"]}"><div style="flex: 1"><div style="font-size: 12px; color: {t["text2"]}">Billing entity</div><div style="font-size: 14px; font-weight: 600">JD Fusion Pvt Ltd</div></div>'
           f'<div style="flex: 1"><div style="font-size: 12px; color: {t["text2"]}">GSTIN</div><div class="tnum" style="font-size: 14px; font-weight: 600; font-family: {MONO}">[YOUR GSTIN]</div></div>{btn(t, "Edit", "g")}</div>')
    content = (plan + sec('Compare plans', f'<div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-top: 12px">{comp}</div>', 'Prices exclude 18% GST. Placeholder prices.')
               + f'<div style="display: flex; gap: 16px"><div style="flex: 1.6; min-width: 0">{sec("Invoices", inv)}</div><div style="flex: 1; min-width: 0">{sec("Payment method", pay)}</div></div>')
    return settings('Plan & billing', 'Plan & billing', 'Owner only', content)


SCREENS = [('SetNotifications', notifications, 'Settings · Notifications'), ('SetAppearance', appearance, 'Settings · Appearance'), ('SetMembers', members, 'Admin · Members + drawer'),
           ('SetRoles', roles, 'Admin · Roles & permissions'), ('SetSecurity', security, 'Admin · Security & audit log'), ('SetIntegrations', integrations, 'Admin · Integrations directory'),
           ('SetBuild', build, 'Admin · Build your own'), ('SetBilling', billing, 'Admin · Billing')]

if __name__ == '__main__':
    import sys
    for n, f, _ in SCREENS:
        open(f'{sys.argv[1]}/{n}.dc.html', 'w').write(f())

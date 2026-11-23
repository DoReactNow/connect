from kit import *
import calendar


def subnav(t, active='My Tasks'):
    def it(icon, label, n=None, on=False):
        return (f'<button class="row{" row-on" if on else ""}" {"aria-current=" + chr(34) + "page" + chr(34) if on else ""} style="gap: 10px; height: 36px; padding: 0 10px; color: {t["brandText"] if on else t["text"]}">'
                f'{ic(icon, 17, t["brandText"] if on else t["text2"])}<span style="flex: 1; font-size: 14px; font-weight: {700 if on else 500}">{label}</span>'
                + (f'<span class="tnum" style="font-size: 12px; font-weight: 600; color: {t["brandText"] if on else t["muted"]}">{n}</span>' if n else '') + '</button>')
    projs = ''.join(f'<button class="row{" row-on" if active == p else ""}" style="gap: 10px; height: 34px; padding: 0 10px"><span style="width: 10px; height: 10px; border-radius: 3px; background: {c}; margin: 0 3px"></span>'
                    f'<span style="flex: 1; font-size: 14px; font-weight: {700 if active == p else 500}; color: {t["brandText"] if active == p else t["text"]}">{p}</span></button>' for p, c in PROJ.items())
    return (f'<aside aria-label="Tasks navigation" class="convlist" style="width: 240px; flex: 0 0 240px; display: flex; flex-direction: column; gap: 2px; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; padding: 16px 10px">'
            f'<div style="display: flex; align-items: center; padding: 0 6px 10px">{h(t, "Tasks", 18)}<span style="flex: 1"></span>{ibtn(t, "plus", "New task")}</div>'
            + it('inbox', 'My Tasks', '12', active == 'My Tasks') + it('send', 'Assigned by me', '8') + it('users', 'Team queue', '3')
            + f'<div style="display: flex; align-items: center; padding: 18px 10px 6px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}">Projects<span style="flex: 1"></span></div>'
            + projs + f'<button class="row" style="gap: 10px; height: 34px; padding: 0 10px; color: {t["brandText"]}; font-size: 14px; font-weight: 600">{ic("plus", 16, t["brandText"], 2)}New project</button>'
            + f'<span style="flex: 1"></span><button class="row" style="gap: 10px; height: 36px; padding: 0 10px; font-size: 14px">{ic("monitor", 17, t["text2"])}Manager dashboard</button></aside>')


TASKS = [
    # num, title, project, prio, labels, assignees, due, dkind, comments, status
    ('CX-138', 'Fix mobile nav overflow', 'Website Revamp', 'Urgent', ['bug', 'mobile'], ['amit'], 'Overdue 2d', 'danger', 6, 'In review'),
    ('CX-127', 'Collect GST numbers from 3 vendors', 'Billing', 'Medium', ['billing'], ['amit', 'neha'], 'Overdue 1d', 'danger', 2, 'In progress'),
    ('CX-160', 'Review launch checklist', 'Product Launch', 'High', ['gtm'], ['amit'], 'Today 6 PM', 'warning', 4, 'To do'),
    ('CX-149', 'Sign off GST invoice template', 'Billing', 'Medium', ['billing', 'legal'], ['amit'], 'Today 4:30 PM', 'warning', 1, 'In progress'),
    ('CX-152', 'Reply to Acme renewal thread', 'Sales Ops', 'Medium', [], ['amit', 'karan'], 'Today 7 PM', 'warning', 0, 'To do'),
    ('CX-163', 'Approve launch email copy', 'Product Launch', 'High', ['copy'], ['amit'], 'Tue 24', 'neutral', 3, 'To do'),
    ('CX-158', 'Interview: senior frontend (Round 2)', 'Hiring', 'Medium', [], ['amit', 'meera'], 'Wed 25', 'neutral', 0, 'To do'),
]


def task_row(t, r, cols=True):
    num, title, proj, pr, labels, who, due, dk, cm, st = r
    labs = ''.join(label_chip(t, l) for l in labels)
    return (f'<div class="row" style="gap: 12px; padding: 10px 12px; border-radius: 10px">{circlecheck(t, st == "Done", "Complete " + num)}'
            f'<span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {t["muted"]}; width: 54px; flex: 0 0 54px">{num}</span>'
            f'<span style="flex: 1 1 200px; min-width: 0; display: flex; align-items: center; gap: 8px"><span style="font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>{labs}</span>'
            f'<span style="width: 140px; flex: 0 0 140px">{proj_chip(t, proj)}</span>'
            f'<span style="width: 74px; flex: 0 0 74px">{prio(t, pr)}</span>'
            f'<span style="width: 56px; flex: 0 0 56px">{stack(t, who, 24)}</span>'
            f'<span style="width: 124px; flex: 0 0 124px">{due_chip(t, due, dk)}</span>'
            f'<span class="tnum" style="width: 40px; flex: 0 0 40px; display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: {t["muted"]}">{ic("chat", 13, t["muted"]) + str(cm) if cm else ""}</span>'
            f'<span style="width: 92px; flex: 0 0 92px; display: flex; justify-content: flex-end">{status_pill(t, st)}</span></div>')


def group(t, label, n, rows, color=None):
    return (f'<div style="margin-top: 14px"><button style="display: flex; align-items: center; gap: 6px; padding: 4px 6px; font-size: 13px; font-weight: 700; color: {color or t["text"]}" aria-expanded="true">'
            f'{ic("down", 15, color or t["text2"], 2)}{label}<span class="tnum" style="font-size: 12px; color: {t["muted"]}; font-weight: 600">{n}</span></button>'
            f'<div style="border-top: 1px solid {t["border"]}; margin-top: 4px">{"".join(task_row(t, r) for r in rows)}</div></div>')


def my_tasks(t):
    tabs = ''.join(
        f'<button class="tab{" tab-on" if on else ""}" role="tab" aria-selected="{"true" if on else "false"}" style="height: 40px; font-size: 14px">{lab}'
        + (f'<span class="tnum" style="font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: {bg}; color: {fg}">{n}</span>' if n else '') + '</button>'
        for lab, n, on, bg, fg in [('Today', '5', True, t['tint'], t['brandText']), ('Upcoming', '9', False, t['hover'], t['text2']),
                                   ('Overdue', '2', False, t['dangerTint'], t['danger']), ('Completed', '', False, '', '')])
    qa = (f'<div class="composer" style="display: flex; align-items: center; gap: 10px; height: 46px; padding: 0 8px 0 14px; border-radius: 12px; border: 1px dashed {t["border2"]}; background: {t["well"]}; margin-top: 18px">'
          f'{ic("plus", 18, t["brandText"], 2)}<label class="sr" for="qa-{t["name"]}">Add a task</label>'
          f'<input id="qa-{t["name"]}" placeholder="Add a task… type @ to assign, # for project, a date like ‘Fri 5pm’" style="flex: 1; border: 0; outline: none; background: transparent; font-size: 14px; height: 40px">'
          f'<span style="font-size: 12px; color: {t["muted"]}">{kbd(t, "↵")} to add</span></div>')
    colhead = (f'<div style="display: flex; gap: 12px; padding: 14px 12px 0; font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}">'
               f'<span style="width: 18px"></span><span style="width: 54px">ID</span><span style="flex: 1 1 200px">Task</span><span style="width: 140px">Project</span><span style="width: 74px">Priority</span>'
               f'<span style="width: 56px">Who</span><span style="width: 124px">Due</span><span style="width: 40px"></span><span style="width: 92px; text-align: right">Status</span></div>')
    main_ = (f'<main class="scroll" style="flex: 1; min-width: 0; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; overflow-y: auto; padding: 22px 24px">'
             f'<div style="display: flex; align-items: center; gap: 10px">{h(t, "My Tasks", 22, "h1")}<span style="flex: 1"></span>'
             f'{btn(t, "Filter", "s", "settings")}{btn(t, "Group: Due date", "s")}{btn(t, "New task", "p", "plus")}</div>'
             f'<div role="tablist" style="display: flex; gap: 24px; border-bottom: 1px solid {t["border"]}; margin-top: 10px">{tabs}</div>{qa}{colhead}'
             + group(t, 'Overdue', 2, TASKS[:2], t['danger']) + group(t, 'Due today · Mon 23 Nov', 3, TASKS[2:5]) + group(t, 'Coming up', 2, TASKS[5:7])
             + '</main>')
    return shell(t, 'Tasks', f'<div style="flex: 1; min-width: 0; display: flex; gap: 12px; padding: 12px">{subnav(t)}{main_}</div>', 'Connect · My Tasks')


def proj_header(t, view):
    return (f'<div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap">'
            f'<span style="width: 38px; height: 38px; border-radius: 11px; background: #0EA5E9; color: #FFFFFF; display: flex; align-items: center; justify-content: center">{ic("monitor", 19, "#FFFFFF", 2)}</span>'
            f'<div><div style="display: flex; align-items: center; gap: 8px">{h(t, "Website Revamp", 20, "h1")}<button class="ib" aria-label="Favourite" style="width: 26px; height: 26px">{ic("star", 15)}</button></div>'
            f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 2px; font-size: 12px; color: {t["text2"]}"><a href="#" class="chip" style="height: 22px; padding: 0 8px; font-size: 12px; text-decoration: none">{ic("hash", 12, "currentColor", 2)}website-revamp</a>'
            f'<span class="tnum">24 tasks · 62% done</span></div></div>'
            f'<span style="flex: 1"></span>{stack(t, ["ravi", "ananya", "arjun", "sneha"], 28)}'
            f'{seg(t, ["List", "Board", "Calendar"], view, 36)}{btn(t, "Filter", "s", "settings")}{btn(t, "Sort", "s", "list")}{btn(t, "New task", "p", "plus")}</div>')


def kcard(t, r, drag=False, ghost=False):
    if ghost:
        return f'<div aria-hidden="true" style="height: 128px; border-radius: 12px; border: 2px dashed {t["brand"]}; background: {t["tint"]}; opacity: .7"></div>'
    title, labels, chk, due, dk, pr, who, att, cm = r
    st = f'transform: rotate(-2.5deg); box-shadow: {t["shadow"]}; border-color: {t["brand"]}; position: absolute; left: 14px; right: -40px; top: 180px; z-index: 2' if drag else ''
    ck = ''
    if chk:
        a, b = chk
        ck = (f'<span class="tnum" style="display: inline-flex; align-items: center; gap: 4px; font-size: 12px; color: {t["text2"]}">{ic("tasks", 13, t["text2"])}{a}/{b}</span>')
    bar = (f'<div aria-hidden="true" style="height: 4px; border-radius: 999px; background: {t["hover"]}; overflow: hidden"><span style="display: block; height: 100%; width: {round(100*chk[0]/chk[1])}%; background: {t["online"]}"></span></div>' if chk else '')
    return (f'<article tabindex="0" aria-label="{title}" style="background: {t["raised"] if t["name"]=="dark" else t["surface"]}; border: 1px solid {t["border"]}; border-radius: 12px; padding: 12px; display: flex; flex-direction: column; gap: 9px; cursor: grab; {st}">'
            f'<div style="display: flex; gap: 6px; flex-wrap: wrap">{"".join(label_chip(t, l) for l in labels)}</div>'
            f'<div style="font-size: 14px; font-weight: 600; line-height: 19px">{title}</div>{bar}'
            f'<div style="display: flex; align-items: center; gap: 8px">{due_chip(t, due, dk) if due else ""}{prio(t, pr, False)}{ck}<span style="flex: 1"></span>'
            + (f'<span style="display: inline-flex; align-items: center; gap: 3px; font-size: 12px; color: {t["muted"]}">{ic("link", 12, t["muted"])}{att}</span>' if att else '')
            + (f'<span style="display: inline-flex; align-items: center; gap: 3px; font-size: 12px; color: {t["muted"]}">{ic("chat", 12, t["muted"])}{cm}</span>' if cm else '')
            + f'{avatar(t, who, 22)}</div></article>')


def board(t):
    cols = [
        ('To do', t['offline'], 6, [
            ('Write 404 page copy', ['copy'], None, 'Fri 27', 'neutral', 'Low', 'priya', 0, 2),
            ('Audit image sizes on blog', ['frontend'], (0, 4), 'Mon 30', 'neutral', 'Medium', 'arjun', 1, 0),
            ('Cookie banner (DPDP)', ['legal', 'frontend'], None, '2 Dec', 'neutral', 'High', 'sneha', 0, 1)], False),
        ('In progress', t['info'], 5, [
            ('Finalise pricing page copy', ['copy', 'gtm'], (3, 5), 'Fri 27', 'warning', 'High', 'ravi', 2, 8),
            ('Rebuild header navigation', ['frontend'], (2, 6), 'Thu 26', 'warning', 'Medium', 'arjun', 0, 3)], True),
        ('In review', t['away'], 3, [
            ('Fix mobile nav overflow', ['bug', 'mobile'], (4, 4), 'Overdue 2d', 'danger', 'Urgent', 'ravi', 1, 6),
            ('Hero illustration v2', ['design'], None, 'Wed 25', 'neutral', 'Medium', 'ananya', 3, 4)], False),
        ('Done', t['online'], 10, [
            ('Set up Razorpay test keys', ['billing'], (3, 3), None, 'done', 'Low', 'karan', 0, 1),
            ('Migrate to Next.js 15', ['frontend'], (5, 5), None, 'done', 'High', 'arjun', 0, 12)], False),
    ]
    out = ''
    for name, c, n, cards, has_ghost in cols:
        body = ''.join(kcard(t, r) for r in cards)
        if has_ghost:
            body = kcard(t, cards[0]) + kcard(t, None, ghost=True) + kcard(t, cards[1])
        drag = kcard(t, ('Add GST tooltip to checkout', ['frontend', 'billing'], (1, 3), 'Tue 1', 'neutral', 'Medium', 'ravi', 0, 2), drag=True) if name == 'In progress' else ''
        out += (f'<section aria-label="{name}" style="flex: 1 1 0; min-width: 240px; display: flex; flex-direction: column; gap: 10px; background: {t["well"]}; border: 1px solid {t["border"]}; border-radius: 14px; padding: 12px; position: relative">'
                f'<div style="display: flex; align-items: center; gap: 8px; padding: 2px 4px"><span style="width: 8px; height: 8px; border-radius: 50%; background: {c}"></span>'
                f'<h3 style="margin: 0; font-size: 14px; font-weight: 700">{name}</h3><span class="tnum" style="font-size: 12px; font-weight: 600; color: {t["muted"]}">{n}</span><span style="flex: 1"></span>'
                f'<button class="ib" aria-label="Add task to {name}" style="width: 26px; height: 26px">{ic("plus", 15)}</button></div>{body}{drag}'
                f'<button class="row" style="gap: 6px; height: 34px; padding: 0 8px; font-size: 13px; color: {t["text2"]}">{ic("plus", 14)}Add task</button></section>')
    main_ = (f'<main style="flex: 1; min-width: 0; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; padding: 20px 22px; display: flex; flex-direction: column; gap: 18px; overflow: hidden">'
             f'{proj_header(t, "Board")}<div class="scroll" style="flex: 1; min-height: 0; display: flex; gap: 12px; overflow-x: auto; align-items: flex-start">{out}</div></main>')
    return shell(t, 'Tasks', f'<div style="flex: 1; min-width: 0; display: flex; gap: 12px; padding: 12px">{subnav(t, "Website Revamp")}{main_}</div>',
                 'Connect · Project board' + (' (dark)' if t['name'] == 'dark' else ''))


def list_view(t):
    def r(num, title, who, due, dk, pr, st, edit=False, hover=False):
        cell = lambda inner, w, ed=False: (f'<span style="width: {w}px; flex: 0 0 {w}px; display: flex; align-items: center; height: 32px; padding: 0 8px; border-radius: 8px; '
                                           + (f'box-shadow: inset 0 0 0 1.5px {t["brand"]}; background: {t["surface"]}' if ed else (f'box-shadow: inset 0 0 0 1px {t["border"]}' if hover else '')) + f'">{inner}</span>')
        menu = ''
        if edit:
            opts = ''.join(f'<button role="option" aria-selected="{"true" if s == st else "false"}" class="row" style="gap: 8px; height: 32px; padding: 0 8px; {("background: " + t["hover"]) if s == st else ""}">{status_pill(t, s)}<span style="flex: 1"></span>{ic("check", 14, t["brandText"], 2) if s == st else ""}</button>'
                           for s in ['To do', 'In progress', 'In review', 'Done', 'Blocked'])
            menu = (f'<div role="listbox" aria-label="Status" style="position: absolute; right: 0; top: 40px; width: 200px; padding: 6px; border-radius: 12px; background: {t["surface"]}; border: 1px solid {t["border"]}; box-shadow: {t["shadow"]}; z-index: 3">{opts}</div>')
        return (f'<div class="row" style="gap: 10px; padding: 4px 12px; position: relative">{circlecheck(t, st == "Done")}'
                f'<span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {t["muted"]}; width: 54px">{num}</span>'
                f'<span style="flex: 1; font-size: 14px; font-weight: 600; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; {"text-decoration: line-through; color: " + t["text2"] if st == "Done" else ""}">{title}</span>'
                + cell(person(t, who, 22), 170) + cell(due_chip(t, due, dk), 140) + cell(prio(t, pr), 110) + cell(status_pill(t, st) + f'<span style="flex: 1"></span>{ic("down", 14, t["muted"])}', 150, edit)
                + f'{menu}</div>')
    hdr = (f'<div style="display: flex; gap: 10px; padding: 0 12px 8px; font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}; border-bottom: 1px solid {t["border"]}">'
           f'<span style="width: 18px"></span><span style="width: 54px">ID</span><span style="flex: 1">Task</span><span style="width: 170px; padding-left: 8px">Assignee</span><span style="width: 140px; padding-left: 8px">Due</span><span style="width: 110px; padding-left: 8px">Priority</span><span style="width: 150px; padding-left: 8px">Status</span></div>')
    g = lambda name, c, n, rows, open_=True: (f'<div style="margin-top: 12px"><button aria-expanded="{"true" if open_ else "false"}" style="display: flex; align-items: center; gap: 8px; padding: 6px 8px; font-size: 13px; font-weight: 700">{ic("down" if open_ else "right", 15, t["text2"], 2)}'
                                              f'<span style="width: 8px; height: 8px; border-radius: 50%; background: {c}"></span>{name}<span class="tnum" style="color: {t["muted"]}; font-weight: 600">{n}</span></button>{rows if open_ else ""}</div>')
    body = (hdr
            + g('In progress', t['info'], 5, r('CX-142', 'Finalise pricing page copy', 'ravi', 'Fri 27', 'warning', 'High', 'In progress', edit=True)
                + r('CX-147', 'Rebuild header navigation', 'arjun', 'Thu 26', 'warning', 'Medium', 'In progress', hover=True)
                + r('CX-151', 'Add GST tooltip to checkout', 'ravi', 'Tue 1 Dec', 'neutral', 'Medium', 'In progress'))
            + g('In review', t['away'], 3, r('CX-138', 'Fix mobile nav overflow', 'ravi', 'Overdue 2d', 'danger', 'Urgent', 'In review')
                + r('CX-144', 'Hero illustration v2', 'ananya', 'Wed 25', 'neutral', 'Medium', 'In review'))
            + g('To do', t['offline'], 6, r('CX-155', 'Write 404 page copy', 'priya', 'Fri 27', 'neutral', 'Low', 'To do')
                + r('CX-156', 'Audit image sizes on blog', 'arjun', 'Mon 30', 'neutral', 'Medium', 'To do')
                + r('CX-159', 'Cookie banner (DPDP)', 'sneha', '2 Dec', 'neutral', 'High', 'To do'))
            + g('Done', t['online'], 10, '', False))
    main_ = (f'<main class="scroll" style="flex: 1; min-width: 0; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; padding: 20px 22px; overflow-y: auto">'
             f'{proj_header(t, "List")}<div style="height: 20px"></div>{body}</main>')
    return shell(t, 'Tasks', f'<div style="flex: 1; min-width: 0; display: flex; gap: 12px; padding: 12px">{subnav(t, "Website Revamp")}{main_}</div>', 'Connect · Project list')


def cal_view(t):
    cal = calendar.Calendar(firstweekday=0)
    weeks = cal.monthdatescalendar(2026, 11)
    ev = {
        (11, 18): [('Migrate to Next.js 15', 'online')], (11, 20): [('Razorpay test keys', 'online')],
        (11, 21): [('Mobile nav overflow', 'danger')], (11, 23): [('Review launch checklist', 'info'), ('GST invoice template', 'info')],
        (11, 25): [('Hero illustration v2', 'away')], (11, 26): [('Rebuild header nav', 'info')],
        (11, 27): [('Pricing page copy', 'info'), ('404 page copy', 'offline'), ('Launch email', 'offline')],
        (11, 30): [('Audit blog images', 'offline'), ('Launch day', 'info')], (12, 1): [('GST tooltip', 'info')], (12, 2): [('Cookie banner', 'offline')],
        (11, 10): [('Sitemap cleanup', 'online')], (11, 12): [('Footer links', 'online')], (11, 4): [('Kickoff', 'online')],
    }
    head = ''.join(f'<div style="padding: 8px 10px; font-size: 12px; font-weight: 700; color: {t["text2"]}">{d}</div>' for d in ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    cells = ''
    for w in weeks:
        for d in w:
            inm = d.month == 11
            today = (d.month, d.day) == (11, 23)
            num = (f'<span class="tnum" style="display: inline-flex; width: 24px; height: 24px; align-items: center; justify-content: center; border-radius: 50%; font-size: 12px; font-weight: 700; '
                   + (f'background: {t["brand"]}; color: #FFFFFF' if today else f'color: {t["text"] if inm else t["muted"]}') + f'">{d.day}</span>')
            items = ev.get((d.month, d.day), [])
            chips = ''.join(f'<button style="display: flex; align-items: center; gap: 5px; width: 100%; height: 22px; padding: 0 6px; border-radius: 6px; background: {t["hover"]}; font-size: 11px; font-weight: 600; color: {t["text"]}; text-align: left; white-space: nowrap; overflow: hidden">'
                            f'<span style="width: 6px; height: 6px; border-radius: 50%; background: {t[k]}; flex: 0 0 6px"></span><span style="overflow: hidden; text-overflow: ellipsis">{x}</span></button>' for x, k in items[:2])
            more = f'<span style="font-size: 11px; font-weight: 600; color: {t["brandText"]}; padding-left: 6px">+{len(items)-2} more</span>' if len(items) > 2 else ''
            cells += (f'<div style="min-height: 0; padding: 6px; border-right: 1px solid {t["border"]}; border-bottom: 1px solid {t["border"]}; display: flex; flex-direction: column; gap: 3px; background: {t["surface"] if inm else t["well"]}">{num}{chips}{more}</div>')
    grid = (f'<div style="flex: 1; min-height: 0; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); grid-template-rows: auto repeat({len(weeks)}, minmax(0, 1fr)); border-top: 1px solid {t["border"]}; border-left: 1px solid {t["border"]}; border-radius: 12px; overflow: hidden">{head}{cells}</div>')
    nav = (f'<div style="display: flex; align-items: center; gap: 8px"><button class="ib" aria-label="Previous month" style="width: 32px; height: 32px; transform: rotate(180deg)">{ic("right", 16)}</button>'
           f'<strong style="font-size: 16px">November 2026</strong><button class="ib" aria-label="Next month" style="width: 32px; height: 32px">{ic("right", 16)}</button>{btn(t, "Today", "s", hgt=30)}'
           f'<span style="flex: 1"></span>' + ''.join(f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: {t["text2"]}"><span style="width: 8px; height: 8px; border-radius: 50%; background: {t[k]}"></span>{n}</span>' for n, k in [('To do', 'offline'), ('In progress', 'info'), ('In review', 'away'), ('Done', 'online'), ('Overdue', 'danger')]) + '</div>')
    main_ = (f'<main style="flex: 1; min-width: 0; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; padding: 20px 22px; display: flex; flex-direction: column; gap: 16px; overflow: hidden">'
             f'{proj_header(t, "Calendar")}{nav}{grid}</main>')
    return shell(t, 'Tasks', f'<div style="flex: 1; min-width: 0; display: flex; gap: 12px; padding: 12px">{subnav(t, "Website Revamp")}{main_}</div>', 'Connect · Project calendar')


def drawer_panel(t):
    f = lambda k, v: f'<div style="display: contents"><span style="font-size: 13px; color: {t["text2"]}; align-self: center">{k}</span><span style="display: flex; align-items: center; gap: 8px; min-height: 32px; flex-wrap: wrap">{v}</span></div>'
    fields = (f'<div style="display: grid; grid-template-columns: 120px minmax(0, 1fr); gap: 6px 12px; margin-top: 18px">'
              + f('Assignees', person(t, 'ravi', 24) + f'<button class="ib" aria-label="Add assignee" style="width: 26px; height: 26px">{ic("plus", 14)}</button>')
              + f('Reviewer', person(t, 'priya', 24)) + f('Due date', due_chip(t, 'Fri, 27 Nov · 6:00 PM', 'warning')) + f('Start date', f'<span style="font-size: 13px">Mon, 23 Nov</span>')
              + f('Priority', prio(t, 'High')) + f('Labels', label_chip(t, 'copy') + label_chip(t, 'gtm') + f'<button class="ib" aria-label="Add label" style="width: 26px; height: 26px">{ic("plus", 14)}</button>')
              + f('Estimate', '<span class="tnum" style="font-size: 13px">4h · 2h 30m logged</span>') + f('Recurrence', f'<span style="font-size: 13px; color: {t["muted"]}">Does not repeat</span>')
              + f('Requires review', toggle(t, True, 'Requires review')) + '</div>')
    chk = ''.join(f'<div style="display: flex; align-items: center; gap: 10px; padding: 5px 0">{checkbox(t, d)}<span style="font-size: 14px; {"text-decoration: line-through; color: " + t["text2"] if d else ""}">{x}</span></div>'
                  for x, d in [('Headline + subhead for each tier', True), ('GST note above CTA', True), ('FAQ: invoices and refunds', True), ('Legal review of “cancel anytime”', False), ('Hindi copy handoff', False)])
    sect = lambda title, inner, right='': (f'<section style="padding: 16px 0; border-top: 1px solid {t["border"]}"><div style="display: flex; align-items: center; margin-bottom: 8px"><h3 style="margin: 0; flex: 1; font-size: 13px; font-weight: 700">{title}</h3>{right}</div>{inner}</section>')
    act = (f'<div style="display: flex; flex-direction: column; gap: 12px">'
           f'<div style="font-size: 12px; color: {t["text2"]}; display: flex; gap: 8px; align-items: center">{ic("edit", 13, t["muted"])}<strong style="color: {t["text"]}; font-weight: 600">Priya</strong> created this task from a message · Yesterday 7:12 PM</div>'
           f'<div style="font-size: 12px; color: {t["text2"]}; display: flex; gap: 8px; align-items: center">{ic("play", 13, t["muted"])}<strong style="color: {t["text"]}; font-weight: 600">Ravi</strong> changed status To do → In progress · 9:30 AM</div>'
           + incoming(t, 'ravi', '10:31 AM', [bubble_in(t, 'Headlines done. Waiting on legal for the “cancel anytime” line.')])
           + incoming(t, 'priya', '10:40 AM', [bubble_in(t, 'I’ll nudge them. Hindi copy can slip to next week.')]) + '</div>'
           f'<div class="composer" style="display: flex; align-items: center; gap: 8px; margin-top: 12px; border: 1px solid {t["border2"]}; border-radius: 12px; padding: 4px 4px 4px 12px">'
           f'<label class="sr" for="cmt">Comment</label><input id="cmt" placeholder="Write a comment… @ to mention" style="flex: 1; border: 0; outline: none; background: transparent; height: 34px; font-size: 14px">'
           f'<button class="btn-p" aria-label="Send comment" style="width: 34px; height: 32px">{ic("send", 14, "#FFFFFF", 2)}</button></div>')
    src = (f'<a href="#" style="display: flex; gap: 10px; padding: 12px; border-radius: 12px; border: 1px solid {t["border"]}; background: {t["well"]}; text-decoration: none; color: {t["text"]}">'
           f'{ic("chat", 18, t["brandText"])}<span style="flex: 1; min-width: 0"><span style="display: block; font-size: 12px; color: {t["text2"]}">Created from message in #product-launch</span>'
           f'<span style="display: block; font-size: 13px; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis"><strong>Ravi Kumar:</strong> the GST note under Business is easy to miss…</span></span>{ic("right", 15, t["muted"])}</a>')
    att = file_attach(t, 'pricing-copy-v4.docx', 'DOCX · 64 KB', 'DOC')
    sublist = ''.join(f'<div style="display: flex; align-items: center; gap: 10px; padding: 5px 0">{circlecheck(t, d)}<span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {t["muted"]}">{n}</span><span style="flex: 1; font-size: 14px">{x}</span>{avatar(t, w, 20)}</div>'
                      for n, x, w, d in [('CX-142.1', 'Tier comparison microcopy', 'ananya', True), ('CX-142.2', 'Hindi translation', 'neha', False)])
    return (f'<aside role="dialog" aria-label="Task CX-142" style="width: 520px; height: 100%; background: {t["surface"]}; border-left: 1px solid {t["border"]}; box-shadow: {t["shadow"]}; display: flex; flex-direction: column">'
            f'<div style="display: flex; align-items: center; gap: 8px; padding: 14px 16px 14px 24px; border-bottom: 1px solid {t["border"]}">'
            f'<span style="font-size: 12px; color: {t["text2"]}">Website Revamp</span>{ic("right", 13, t["muted"])}<span class="tnum" style="font-family: {MONO}; font-size: 12px; color: {t["text2"]}">CX-142</span>'
            f'<span style="flex: 1"></span>{ibtn(t, "link", "Copy link")}{ibtn(t, "more", "More")}{ibtn(t, "x", "Close")}</div>'
            f'<div class="scroll" style="flex: 1; overflow-y: auto; padding: 20px 24px">'
            f'<label class="sr" for="ttl">Title</label><input id="ttl" value="Finalise pricing page copy" style="width: 100%; border: 0; outline: none; background: transparent; font-size: 22px; font-weight: 700; padding: 0">'
            f'<div style="display: flex; gap: 8px; margin-top: 12px"><button class="btn-s" aria-haspopup="listbox" style="height: 34px; padding: 0 10px; font-size: 13px; gap: 8px">{status_pill(t, "In progress")}{ic("down", 14)}</button>'
            f'{btn(t, "Mark done", "p", "check")}{btn(t, "Send back", "s", "reply")}</div>{fields}'
            + sect('Description', f'<p style="margin: 0; font-size: 14px; line-height: 21px">Final copy for Free, Standard and Business tiers. GST note must sit <strong>above</strong> the CTA. Keep each tier description under 20 words.</p>')
            + sect('Checklist', f'<div aria-hidden="true" style="height: 6px; border-radius: 999px; background: {t["hover"]}; margin-bottom: 8px; overflow: hidden"><span style="display: block; width: 60%; height: 100%; background: {t["online"]}"></span></div>{chk}', f'<span class="tnum" style="font-size: 12px; color: {t["text2"]}">3/5</span>')
            + sect('Subtasks', sublist, f'<button class="ib" aria-label="Add subtask" style="width: 26px; height: 26px">{ic("plus", 14)}</button>')
            + sect('Attachments', att) + sect('Source', src) + sect('Activity & comments', act)
            + '</div></aside>')


def drawer_screen(t, sendback=False):
    base = list_view(t)
    # take list body from list_view and place overlay inside root div
    inner_overlay = overlay(drawer_panel(t), 'right', '0', 'rgba(20,24,36,.28)')
    if sendback:
        dlg = modal(t, 'Send back to Priya?', (
            f'<p style="margin: 0 0 14px; font-size: 14px; color: {t["text2"]}">Priya is the reviewer. She’ll see your reason and the new date, and can accept or keep the original.</p>'
            f'<div style="display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px"><label for="rsn" style="font-size: 13px; font-weight: 600">Reason</label>'
            f'<textarea id="rsn" class="field" rows="3" style="padding: 10px 12px; font-size: 14px; line-height: 20px; resize: none; border-color: {t["brand"]}; box-shadow: 0 0 0 3px {t["tint"]}">Legal hasn’t approved the “cancel anytime” line yet. I can finish everything else by Friday.</textarea></div>'
            f'<div style="display: flex; gap: 12px">{select(t, "rt", "Type", "Request more time", "50%")}{field(t, "nd", "Proposed due date", "Tue, 1 Dec · 6:00 PM", w="50%")}</div>'
            f'<div style="display: flex; gap: 8px; margin-top: 14px; padding: 10px 12px; border-radius: 10px; background: {t["warnTint"]}; color: {t["warning"]}; font-size: 13px">{ic("info", 16, t["warning"], 2)}This moves the launch-day dependency by 2 days.</div>'),
            btn(t, 'Cancel', 'g') + btn(t, 'Send back', 'p', 'reply'), 520, 'CX-142 · Finalise pricing page copy')
        inner_overlay += overlay(dlg, 'center', '40px', 'rgba(20,24,36,.35)')
    idx = base.rfind('</div>\n</x-dc>')
    return base[:idx] + inner_overlay + base[idx:]


def create_from_msg(t):
    tb = (f'<div role="toolbar" aria-label="Message actions" style="position: absolute; top: -18px; right: 12px; display: flex; gap: 2px; padding: 3px; border-radius: 10px; background: {t["surface"]}; border: 1px solid {t["border"]}; box-shadow: {t["shadow"]}">'
          + ''.join(f'<button class="ib{" ib-on" if on else ""}" aria-label="{l}" style="width: 32px; height: 32px; border-radius: 8px">{ic(i, 17)}</button>' for i, l, on in [('smile', 'React', False), ('reply', 'Reply in thread', False), ('newtask', 'Create task', True), ('more', 'More', False)])
          + f'<span role="tooltip" style="position: absolute; top: -34px; left: 52px; padding: 5px 9px; border-radius: 8px; background: #141824; color: #FFFFFF; font-size: 12px; font-weight: 600; white-space: nowrap">Create task {kbd(t, "T")}</span></div>')
    msg = (f'<div style="position: relative; padding: 14px 12px 10px; border-radius: 12px; background: {t["hover"]}">{tb}'
           + incoming(t, 'ravi', '7:05 PM', [bubble_in(t, f'Looks good. One concern: the GST note under Business is easy to miss. {mention(t, "Amit")} can we move it above the CTA?')], 'online') + '</div>')
    left = (f'<div style="flex: 0 0 520px; display: flex; flex-direction: column; gap: 14px">'
            f'<div style="font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}">1 · Hover any message</div>'
            f'<div style="background: {t["well"]}; border: 1px solid {t["border"]}; border-radius: 16px; padding: 40px 20px 20px">'
            + incoming(t, 'priya', '6:45 PM', [bubble_in(t, 'Latest draft is attached — feedback by tomorrow EOD please.')]) + '<div style="height: 22px"></div>' + msg
            + incoming(t, 'ananya', '7:20 PM', [bubble_in(t, 'Agree. I can also bump it to 13px.')]) + '</div>'
            f'<p style="margin: 0; font-size: 13px; color: {t["text2"]}; line-height: 20px">The toolbar appears on hover or keyboard focus. Shortcut <strong>T</strong> creates a task from the focused message; on mobile it’s in the long-press menu.</p></div>')
    body = (f'<div style="display: flex; flex-direction: column; gap: 14px">'
            f'<div style="padding: 10px 12px; border-radius: 10px; background: {t["well"]}; border: 1px solid {t["border"]}">{quote(t, "Ravi Kumar · #product-launch · 7:05 PM", "Looks good. One concern: the GST note under Business is easy to miss. @Amit can we move it above the CTA?", on_brand=False)}'
            f'<a href="#" style="font-size: 12px; font-weight: 600">View in conversation</a></div>'
            + field(t, 'nt', 'Title', 'Move GST note above the CTA on pricing page', state='focus')
            + f'<div style="display: flex; flex-direction: column; gap: 6px"><label for="nd2" style="font-size: 13px; font-weight: 600">Description</label>'
              f'<textarea id="nd2" class="field" rows="3" style="padding: 10px 12px; font-size: 14px; line-height: 20px; resize: none">Ravi flagged that the GST note under Business is easy to miss. Move it above the CTA on all tiers.</textarea></div>'
            + f'<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px">{select(t, "na", "Assignee", "Ravi Kumar")}{select(t, "ndd", "Due", "Thu, 26 Nov")}{select(t, "np", "Project", "Website Revamp")}{select(t, "npr", "Priority", "High")}</div>'
            + f'<div style="display: flex; gap: 18px">{checkbox(t, True, "Post task card in #product-launch")}{checkbox(t, False, "Requires review")}</div></div>')
    right = (f'<div style="flex: 1; display: flex; flex-direction: column; gap: 14px; align-items: flex-start"><div style="font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}">2 · Modal opens pre-filled</div>'
             + modal(t, 'Create task', body, btn(t, 'Cancel', 'g') + btn(t, 'Create task', 'p', 'check'), 560) + '</div>')
    return raw(t, f'<div style="padding: 48px 64px; display: flex; gap: 56px; align-items: flex-start">{left}{right}</div>', 'Connect · Create task from message')


def dashboard(t):
    kpi = lambda label, v, d, kind='neutral': card(t, f'<div style="font-size: 13px; font-weight: 600; color: {t["text2"]}">{label}</div>'
                                                      f'<div class="tnum" style="font-size: 30px; line-height: 38px; font-weight: 700; margin-top: 6px">{v}</div><div style="margin-top: 6px">{pill(t, d, kind, 11)}</div>', 18, 'flex: 1; min-width: 160px')
    kpis = (f'<div style="display: flex; gap: 12px; flex-wrap: wrap">{kpi("Open tasks", "86", "▲ 6 vs last week", "neutral")}{kpi("Overdue", "11", "▲ 3 vs last week", "danger")}'
            f'{kpi("Due this week", "27", "9 due today", "warning")}{kpi("Completed this week", "34", "▲ 12%", "success")}{kpi("Avg. completion time", "2.4 d", "▼ 0.3 d", "success")}</div>')
    people = [('ravi', 14, 3), ('arjun', 11, 1), ('ananya', 9, 0), ('priya', 8, 2), ('sneha', 7, 0), ('karan', 6, 4), ('neha', 5, 1)]
    mx = 16
    bars = ''
    for k, o, od in people:
        ok = o - od
        bars += (f'<div style="display: flex; align-items: center; gap: 12px; height: 30px">{person(t, k, 22)}<span style="flex: 1"></span>'
                 f'<div style="width: 58%; display: flex; gap: 2px; height: 14px">'
                 f'<span title="{PEOPLE[k][0]}: {ok} open, on track" style="width: {ok/mx*100:.1f}%; background: {t["brand"]}; border-radius: {"4px 0 0 4px" if od else "4px"}"></span>'
                 + (f'<span title="{PEOPLE[k][0]}: {od} overdue" style="width: {od/mx*100:.1f}%; background: {t["danger"] if t["name"]=="light" else "#F87171"}; border-radius: 0 4px 4px 0"></span>' if od else '')
                 + f'</div><span class="tnum" style="width: 64px; font-size: 12px; color: {t["text2"]}">{o}{f" · {od} late" if od else ""}</span></div>')
    legend = (f'<div style="display: flex; gap: 16px; font-size: 12px; color: {t["text2"]}"><span style="display: inline-flex; align-items: center; gap: 6px"><span style="width: 10px; height: 10px; border-radius: 3px; background: {t["brand"]}"></span>Open, on track</span>'
              f'<span style="display: inline-flex; align-items: center; gap: 6px"><span style="width: 10px; height: 10px; border-radius: 3px; background: {t["danger"]}"></span>Overdue</span><a href="#" style="font-weight: 600">View as table</a></div>')
    workload = card(t, f'<div style="display: flex; align-items: center; margin-bottom: 12px">{h(t, "Workload by person")}<span style="flex: 1"></span>{legend}</div>{bars}')
    review = card(t, h(t, 'Waiting for review', mb=10) + ''.join(
        f'<div class="row" style="gap: 10px; padding: 8px 6px">{avatar(t, w, 26)}<span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="font-size: 13px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{x}</span>'
        f'<span class="tnum" style="font-size: 12px; color: {t["muted"]}">{n} · waiting {wt}</span></span>{btn(t, "Review", "s", hgt=28, fs=12)}</div>'
        for w, x, n, wt in [('ravi', 'Fix mobile nav overflow', 'CX-138', '2 days'), ('ananya', 'Hero illustration v2', 'CX-144', '5 h'), ('karan', 'Refund policy page', 'CX-133', '1 day'), ('arjun', 'Image CDN config', 'CX-129', '3 h')]), 18)
    od = card(t, h(t, 'Overdue by person', mb=6) + table(t, ['Person', 'Overdue', 'Oldest', 'Most urgent'], [
        [person(t, 'karan', 22), pill(t, '4', 'danger'), '6 days', 'Vendor KYC follow-up'], [person(t, 'ravi', 22), pill(t, '3', 'danger'), '2 days', 'Fix mobile nav overflow'],
        [person(t, 'priya', 22), pill(t, '2', 'danger'), '1 day', 'Launch email copy'], [person(t, 'neha', 22), pill(t, '1', 'danger'), 'Today', 'Collect GST numbers']], dense=True), 18)
    proj = card(t, h(t, 'Project progress', mb=12) + ''.join(
        f'<div style="margin-bottom: 14px"><div style="display: flex; align-items: center; gap: 8px; font-size: 13px; margin-bottom: 6px"><span style="width: 8px; height: 8px; border-radius: 3px; background: {PROJ[p]}"></span><strong style="font-weight: 600; flex: 1">{p}</strong>'
        f'<span class="tnum" style="color: {t["text2"]}">{d}/{n} · {round(100*d/n)}%</span></div><div role="progressbar" aria-label="{p} progress" aria-valuenow="{round(100*d/n)}" aria-valuemin="0" aria-valuemax="100" style="height: 8px; border-radius: 999px; background: {t["hover"]}">'
        f'<span style="display: block; height: 100%; width: {100*d/n:.0f}%; border-radius: 999px; background: {t["brand"]}"></span></div></div>'
        for p, d, n in [('Website Revamp', 15, 24), ('Product Launch', 22, 31), ('Billing', 9, 18), ('Sales Ops', 12, 14), ('Hiring', 3, 9)]), 18)
    main_ = (f'<main class="scroll" style="flex: 1; min-width: 0; overflow-y: auto; padding: 24px 28px">'
             f'<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 18px"><div style="flex: 1">{h(t, "Manager dashboard", 22, "h1")}{sub(t, "Product team · 9 people · updated 2 min ago")}</div>'
             f'{seg(t, ["This week", "Last 30 days", "Quarter"], "This week")}{select(t, "", "", "All projects", "180px")}{btn(t, "Export", "s", "download")}</div>'
             f'{kpis}<div style="display: flex; gap: 16px; margin-top: 16px; flex-wrap: wrap"><div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 16px">{workload}{od}</div>'
             f'<div style="flex: 1 1 340px; display: flex; flex-direction: column; gap: 16px">{review}{proj}</div></div></main>')
    return shell(t, 'Tasks', main_, 'Connect · Manager dashboard')


def channel_tasks(t):
    hd = ch_header(t)
    hd = hd.replace('class="tab tab-on" role="tab" aria-selected="true" style="height: 40px; font-size: 13px; padding: 0 2px">Messages',
                    'class="tab" role="tab" aria-selected="false" style="height: 40px; font-size: 13px; padding: 0 2px">Messages')
    hd = hd.replace('class="tab" role="tab" aria-selected="false" style="height: 40px; font-size: 13px; padding: 0 2px">Tasks',
                    'class="tab tab-on" role="tab" aria-selected="true" style="height: 40px; font-size: 13px; padding: 0 2px">Tasks')
    chips = ''.join(f'<button class="chip{" chip-on" if on else ""}" style="height: 28px; padding: 0 11px; font-size: 12px">{l}</button>' for l, on in [('Open', True), ('Mine', False), ('Overdue', False), ('Done', False)])
    rows = ''.join(
        f'<div class="row" style="gap: 10px; padding: 9px 10px">{circlecheck(t, st == "Done")}<span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {t["muted"]}; width: 52px">{n}</span>'
        f'<span style="flex: 1; min-width: 0; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{x}</span>{avatar(t, w, 22)}'
        f'<span style="width: 108px; display: flex; justify-content: flex-end">{due_chip(t, d, dk)}</span><span style="width: 96px; display: flex; justify-content: flex-end">{status_pill(t, st)}</span></div>'
        for n, x, w, d, dk, st in [('CX-142', 'Finalise pricing page copy', 'ravi', 'Fri 27', 'warning', 'In progress'), ('CX-160', 'Review launch checklist', 'amit', 'Today', 'warning', 'To do'),
                                   ('CX-163', 'Approve launch email copy', 'amit', 'Tue 24', 'neutral', 'To do'), ('CX-138', 'Fix mobile nav overflow', 'ravi', 'Overdue 2d', 'danger', 'In review'),
                                   ('CX-151', 'Add GST tooltip to checkout', 'ravi', 'Tue 1 Dec', 'neutral', 'In progress'), ('CX-155', 'Write launch announcement email', 'priya', '1 Dec', 'neutral', 'To do'),
                                   ('CX-157', 'Press kit for Inc42 and YourStory', 'priya', '28 Nov', 'neutral', 'To do'), ('CX-161', 'Load-test checkout on launch day', 'karan', '29 Nov', 'neutral', 'To do')])
    body = (f'<div class="scroll" style="flex: 1; min-height: 0; overflow-y: auto; padding: 16px 20px; background: {t["well"]}">'
            f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px"><div role="group" aria-label="Filter tasks" style="display: flex; gap: 6px">{chips}</div><span style="flex: 1"></span>'
            f'<a href="#" style="font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 4px">Linked project: Product Launch{ic("right", 14, t["brandText"], 2)}</a></div>'
            f'<div class="composer" style="display: flex; align-items: center; gap: 10px; height: 42px; padding: 0 12px; border-radius: 12px; border: 1px dashed {t["border2"]}; background: {t["surface"]}; margin-bottom: 8px">{ic("plus", 16, t["brandText"], 2)}'
            f'<label class="sr" for="cqa">Add a task to this channel</label><input id="cqa" placeholder="Add a task to Product Launch…" style="flex: 1; border: 0; outline: none; background: transparent; font-size: 14px; height: 38px"></div>'
            f'<div style="background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 12px; padding: 4px">{rows}</div>'
            f'<p class="tnum" style="font-size: 12px; color: {t["muted"]}; margin: 10px 4px 0">12 open · 4 done this week · tasks created from messages link back to the message</p></div>')
    return page('Connect · Channel tasks tab', app_body(t, center=hd + body), state_css(t), P1440)


SCREENS = [
    ('TasksMy', lambda: my_tasks(LIGHT), 'My Tasks'),
    ('TasksBoard', lambda: board(LIGHT), 'Project · Board'),
    ('TasksBoardDark', lambda: board(DARK), 'Project · Board · Dark'),
    ('TasksList', lambda: list_view(LIGHT), 'Project · List (inline edit)'),
    ('TasksCalendar', lambda: cal_view(LIGHT), 'Project · Calendar'),
    ('TaskDrawer', lambda: drawer_screen(LIGHT), 'Task detail drawer'),
    ('TaskSendBack', lambda: drawer_screen(LIGHT, True), 'Send back / request changes'),
    ('TaskFromMessage', lambda: create_from_msg(LIGHT), 'Create task from message'),
    ('TasksDashboard', lambda: dashboard(LIGHT), 'Manager dashboard'),
    ('ChannelTasks', lambda: channel_tasks(LIGHT), 'Channel · Tasks tab'),
]

if __name__ == '__main__':
    import sys
    for n, f, _ in SCREENS:
        open(f'{sys.argv[1]}/{n}.dc.html', 'w').write(f())

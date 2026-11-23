from parts import *
from main import rail, app_body, details

PROPS = '{"$preview":{"width":1440,"height":900}}'


def H(t, s, size=15):
    return f'<h2 style="margin: 0; font-size: {size}px; line-height: 22px; font-weight: 700; color: {t["text"]}">{s}</h2>'


def panel(t, inner, extra=''):
    return f'<section style="background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; {extra}">{inner}</section>'


def sbtn(t, label, icon=None, cls='btn-s', h=30):
    i = ic(icon, 14, '#FFFFFF' if cls == 'btn-p' else 'currentColor', 2) if icon else ''
    return f'<button class="{cls}" style="height: {h}px; padding: 0 10px; font-size: 12px; gap: 6px">{i}{label}</button>'


def shell(t, inner, title):
    body = (f'<div style="height: 900px; display: flex; background: {t["bg"]}; font-family: {FONT}; color: {t["text"]}; font-size: 14px; line-height: 20px; overflow: hidden">{inner}</div>')
    return page(title, body, state_css(t), PROPS)


# ---------------- Thread ----------------
def thread_panel(t):
    replies = (
        incoming(t, 'ravi', '7:05 PM', [bubble_in(t, 'GST note is easy to miss on mobile. Can it go above the CTA?')], 'online')
        + incoming(t, 'ananya', '7:20 PM', [bubble_in(t, 'Agree. I can also bump it to 13px so it passes contrast.')], 'online')
        + incoming(t, 'karan', '8:02 PM', [bubble_in(t, 'Razorpay test checkout shows the tax line correctly now.')], 'away')
        + incoming(t, 'ravi', '', [bubble_in(t, 'Updating the copy tonight. Will post here when done.')], first=False)
    )
    parent = (f'<div style="padding: 12px 16px 6px; background: {t["well"]}; border-bottom: 1px solid {t["border"]}">'
              + incoming(t, 'priya', 'Yesterday, 6:45 PM', [bubble_in(t, 'Latest draft is attached — feedback by tomorrow EOD please.'), image_attach(t, 'pricing-page-v3.png', '1.2 MB', 236, 136)],
                         after=reactions(t, [('👍', 4, True), ('🎉', 2, False)], add=False))
              + '</div>')
    comp = (f'<div style="padding: 10px 16px 16px; border-top: 1px solid {t["border"]}">'
            f'<div class="composer" style="border: 1px solid {t["border2"]}; border-radius: 14px; background: {t["surface"]}">'
            f'<label class="sr" for="threply-{t["name"]}">Reply in thread</label>'
            f'<textarea id="threply-{t["name"]}" rows="2" placeholder="Reply…" style="display: block; width: 100%; border: 0; outline: none; resize: none; background: transparent; padding: 10px 14px 4px; font-size: 14px; line-height: 20px; height: 52px"></textarea>'
            f'<div style="display: flex; align-items: center; gap: 2px; padding: 0 8px 8px">'
            + ''.join(f'<button class="ib" aria-label="{l}" style="width: 30px; height: 30px; border-radius: 8px">{ic(i, 16)}</button>' for i, l in [('plus', 'Attach'), ('smile', 'Emoji'), ('at', 'Mention')])
            + f'<span style="flex: 1"></span><button class="btn-p" aria-label="Send reply" style="height: 32px; width: 36px">{ic("send", 15, "#FFFFFF", 2)}</button></div></div>'
            f'<label style="display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: 13px; color: {t["text2"]}"><input type="checkbox" class="sr">'
            f'<span aria-hidden="true" style="width: 16px; height: 16px; border-radius: 4px; box-shadow: inset 0 0 0 1.5px {t["border2"]}"></span>Also send to <strong style="color: {t["text"]}; font-weight: 600">#product-launch</strong></label></div>')
    return (f'<aside aria-label="Thread" class="details" style="width: 380px; flex: 0 0 380px; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; overflow: hidden; display: flex; flex-direction: column; min-height: 0">'
            f'<div style="display: flex; align-items: center; gap: 8px; padding: 12px 12px 12px 16px; border-bottom: 1px solid {t["border"]}">'
            f'<div style="flex: 1; min-width: 0"><h2 style="margin: 0; font-size: 15px; font-weight: 700">Thread</h2><div style="font-size: 12px; color: {t["text2"]}">#product-launch</div></div>'
            f'<button class="chip chip-on" aria-pressed="true" style="height: 30px; padding: 0 10px; font-size: 12px">{ic("bell", 14, "currentColor", 2)}Following</button>'
            f'<button class="ib" aria-label="Close thread" style="width: 32px; height: 32px">{ic("x", 17)}</button></div>'
            f'<div class="scroll" style="flex: 1; min-height: 0; overflow-y: auto">{parent}'
            f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px 16px 0; font-size: 12px; font-weight: 700; color: {t["text2"]}">4 replies<span style="flex: 1; height: 1px; background: {t["border"]}"></span></div>'
            f'<div style="padding: 4px 16px 8px">{replies}</div></div>{comp}</aside>')


def thread():
    t = LIGHT
    return page('Connect · Thread', app_body(t, thread_panel(t)), state_css(t), PROPS)


# ---------------- Home ----------------
def home(t):
    def need(icon_html, title, snippet, time, actions, kind):
        return (f'<div class="row" style="align-items: flex-start; gap: 12px; padding: 12px; border-radius: 12px">{icon_html}'
                f'<div style="flex: 1; min-width: 0"><div style="display: flex; align-items: baseline; gap: 8px"><span style="flex: 1; font-size: 14px; color: {t["text"]}">{title}</span>'
                f'<span class="tnum" style="font-size: 12px; color: {t["muted"]}">{time}</span></div>'
                f'<div style="font-size: 13px; color: {t["text2"]}; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{snippet}</div>'
                f'<div style="display: flex; gap: 6px; margin-top: 10px">{actions}</div></div></div>')

    def badge_av(key, icon, col):
        return (f'<span style="position: relative; display: inline-flex">{avatar(t, key, 36)}'
                f'<span style="position: absolute; right: -4px; bottom: -4px; width: 18px; height: 18px; border-radius: 50%; background: {col}; color: #FFFFFF; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 0 2px {t["surface"]}">{ic(icon, 11, "#FFFFFF", 2.4)}</span></span>')
    snooze = sbtn(t, 'Snooze', 'clock', 'btn-g')
    needs = (
        need(badge_av('ravi', 'at', t['brand']), f'<strong>Ravi Kumar</strong> mentioned you in <strong>#product-launch</strong>',
             '“@Amit can we move the GST note above the CTA?”', '7:05 PM', sbtn(t, 'Reply', 'reply', 'btn-p') + snooze, 'm')
        + need(badge_av('meera', 'chat', '#0E7C6B'), '<strong>Meera Joshi</strong> is waiting for your reply',
               '“Can we sync on Q1 hiring plan?” · 3 hours ago', '9:52 AM', sbtn(t, 'Reply', 'reply', 'btn-p') + snooze, 'dm')
        + need(badge_av('neha', 'check', '#B45309'), '<strong>Neha Gupta</strong> requested approval',
               'Expense: AWS invoice for November · ₹18,400', '9:15 AM', sbtn(t, 'Approve', 'check', 'btn-p') + sbtn(t, 'Decline') + snooze, 'ap')
        + need(badge_av('priya', 'tasks', t['info'] if t['name'] == 'light' else '#2563EB'), '<strong>Priya Sharma</strong> assigned you <strong>CX-160</strong>',
               'Review launch checklist · Due today 6:00 PM', '8:40 AM', sbtn(t, 'Mark done', 'check', 'btn-p') + sbtn(t, 'Open') + snooze, 't')
    )
    needs_card = panel(t, f'<div style="display: flex; align-items: center; gap: 8px; padding: 18px 20px 6px">{H(t, "Needs you")}{count(t, "4")}<span style="flex: 1"></span><a href="#" style="font-size: 13px; font-weight: 700">See all</a></div>'
                       f'<div style="padding: 4px 8px 10px">{needs}</div>')

    def trow(num, title, proj, pcol, prio, due, kind, done=False):
        pc = {'High': t['danger'], 'Medium': t['warning'], 'Low': t['muted'], 'Urgent': t['danger']}[prio]
        box = (f'<button aria-label="Complete {num}" style="width: 18px; height: 18px; border-radius: 50%; flex: 0 0 18px; '
               + (f'background: {t["success"] if t["name"]=="light" else "#16A34A"}; display: flex; align-items: center; justify-content: center">{ic("check", 12, "#FFFFFF", 3)}' if done else f'box-shadow: inset 0 0 0 1.5px {t["border2"]}">') + '</button>')
        return (f'<div class="row" style="gap: 12px; padding: 9px 12px">{box}'
                f'<span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {t["muted"]}; width: 52px">{num}</span>'
                f'<span style="flex: 1; min-width: 0; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; {"text-decoration: line-through; color: " + t["text2"] if done else ""}">{title}</span>'
                f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: {t["text2"]}"><span style="width: 8px; height: 8px; border-radius: 3px; background: {pcol}"></span>{proj}</span>'
                f'<span title="{prio} priority" style="display: inline-flex; color: {pc}">{ic("flag", 14, pc, 2)}</span>'
                f'<span style="width: 108px; display: flex; justify-content: flex-end">{pill(t, due, kind)}</span></div>')
    tasks_card = panel(t, f'<div style="display: flex; align-items: center; gap: 8px; padding: 18px 20px 6px">{H(t, "Tasks due today")}{count(t, "5")}<span style="flex: 1"></span><a href="#" style="font-size: 13px; font-weight: 700">Open My Tasks</a></div>'
                       f'<div style="padding: 4px 8px 10px">'
                       + trow('CX-138', 'Fix mobile nav overflow', 'Website Revamp', '#0EA5E9', 'Urgent', 'Overdue 2d', 'danger')
                       + trow('CX-160', 'Review launch checklist', 'Product Launch', '#7C3AED', 'High', '6:00 PM', 'warning')
                       + trow('CX-149', 'Sign off GST invoice template', 'Billing', '#F97316', 'Medium', '4:30 PM', 'neutral')
                       + trow('CX-152', 'Reply to Acme renewal thread', 'Sales Ops', '#16A34A', 'Medium', '7:00 PM', 'neutral')
                       + trow('CX-131', 'Set up Razorpay test keys', 'Billing', '#F97316', 'Low', 'Done', 'success', True)
                       + '</div>')

    def catch(ch, n, mentions, summary):
        return (f'<div style="padding: 14px; border-radius: 12px; border: 1px solid {t["border"]}; background: {t["well"]}; display: flex; flex-direction: column; gap: 8px">'
                f'<div style="display: flex; align-items: center; gap: 6px">{ic("hash", 15, t["text2"], 2)}<strong style="font-size: 14px">{ch}</strong>'
                f'<span class="tnum" style="font-size: 12px; color: {t["text2"]}">{n} new</span>{count(t, mentions) if mentions else ""}<span style="flex: 1"></span>'
                f'<button class="ib" aria-label="Dismiss summary for {ch}" style="width: 26px; height: 26px; border-radius: 7px">{ic("x", 14)}</button></div>'
                f'<div>{pill(t, ic("star", 11, "currentColor", 2) + "AI summary", "brand", 11)}</div>'
                f'<p style="margin: 0; font-size: 13px; line-height: 19px; color: {t["text"]}; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden">{summary}</p>'
                f'<div style="margin-top: auto"><button class="btn-s" style="height: 30px; padding: 0 12px; font-size: 12px">Open channel</button></div></div>')
    catch_card = panel(t, f'<div style="display: flex; align-items: center; gap: 8px; padding: 18px 20px 12px">{H(t, "Catch up")}<span style="font-size: 12px; color: {t["muted"]}">since you were last active · 11:40 PM</span></div>'
                       f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; padding: 0 20px 20px">'
                       + catch('design-review', 14, '2', 'Team picked the softer card style for pricing. Ananya needs your call on the dark-mode banner by Wednesday.')
                       + catch('support-escalations', 5, '', 'Two enterprise tickets about SSO login loops; Karan has a fix in review. No customer is blocked right now.')
                       + catch('frontend', 8, '', 'Lint rules updated and the Next.js upgrade is merged. Build time dropped from 6 to 4 minutes.')
                       + '</div>')

    def th(ch, parent, n, keys):
        return (f'<div class="row" style="gap: 12px; padding: 10px 12px">{ic("thread", 18, t["text2"])}'
                f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="font-size: 12px; color: {t["text2"]}">#{ch}</span>'
                f'<span style="font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{parent}</span></span>'
                f'{stack(t, keys, 22)}<span style="width: 70px; display: flex; justify-content: flex-end">{pill(t, f"{n} new", "brand", 11)}</span></div>')
    threads_card = panel(t, f'<div style="display: flex; align-items: center; gap: 8px; padding: 18px 20px 6px">{H(t, "Threads you follow")}</div>'
                         f'<div style="padding: 4px 8px 10px">' + th('product-launch', 'Latest draft is attached — feedback by tomorrow EOD', 3, ['ravi', 'ananya', 'karan'])
                         + th('frontend', 'Proposal: move to design tokens v2', 2, ['arjun', 'sneha']) + th('general', 'Diwali offsite photos', 6, ['neha', 'vikram', 'priya']) + '</div>')

    days = [('Mon', '23', 3, True), ('Tue', '24', 1, False), ('Wed', '25', 2, False), ('Thu', '26', 0, False), ('Fri', '27', 4, False), ('Sat', '28', 0, False), ('Sun', '29', 0, False)]
    cal = ''.join(
        f'<button aria-label="{d} {n}, {k} tasks due" style="display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 8px 0; border-radius: 10px; '
        f'background: {t["brand"] if on else "transparent"}; color: {"#FFFFFF" if on else t["text"]}">'
        f'<span style="font-size: 11px; font-weight: 600; color: {"#FFFFFF" if on else t["text2"]}">{d}</span><span class="tnum" style="font-size: 15px; font-weight: 700">{n}</span>'
        f'<span style="display: flex; gap: 2px; height: 5px">' + ''.join(f'<span style="width: 5px; height: 5px; border-radius: 50%; background: {"#FFFFFF" if on else t["brand"]}"></span>' for _ in range(min(k, 3))) + '</span></button>'
        for d, n, k, on in days)
    due_list = ''.join(f'<div style="display: flex; align-items: center; gap: 10px; padding: 7px 0; border-top: 1px solid {t["border"]}"><span class="tnum" style="width: 60px; font-size: 12px; color: {c}; font-weight: 600">{tm}</span><span style="font-size: 13px; font-weight: 600; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{x}</span></div>'
                       for tm, x, c in [('Overdue', 'Fix mobile nav overflow', t['danger']), ('4:30 PM', 'Sign off GST invoice template', t['text2']), ('6:00 PM', 'Review launch checklist', t['text2'])])
    week = panel(t, f'<div style="padding: 18px 18px 14px"><div style="display: flex; align-items: center; margin-bottom: 12px">{H(t, "This week")}<span style="flex: 1"></span>'
                    f'<button class="ib" aria-label="Previous week" style="width: 28px; height: 28px; transform: rotate(180deg)">{ic("right", 15)}</button><button class="ib" aria-label="Next week" style="width: 28px; height: 28px">{ic("right", 15)}</button></div>'
                    f'<div style="display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; margin-bottom: 14px">{cal}</div>'
                    f'<div style="font-size: 12px; font-weight: 700; color: {t["text2"]}; letter-spacing: .04em; text-transform: uppercase; margin-bottom: 4px">Today · 3 due</div>{due_list}</div>')
    digest = panel(t, f'<div style="padding: 18px"><label style="display: flex; align-items: flex-start; gap: 12px"><input type="checkbox" role="switch" class="sr" checked>'
                      f'<span style="flex: 1"><span style="display: block; font-size: 15px; font-weight: 700">Daily digest</span><span style="display: block; font-size: 13px; color: {t["text2"]}; margin-top: 2px">A summary of mentions, tasks and unread channels, every weekday at 9:00 AM.</span></span>'
                      f'<span aria-hidden="true" style="width: 36px; height: 20px; border-radius: 999px; padding: 2px; background: {t["brand"]}; display: flex; justify-content: flex-end; flex: 0 0 36px"><span style="width: 16px; height: 16px; border-radius: 50%; background: #FFFFFF"></span></span></label>'
                      f'<div style="display: flex; gap: 6px; margin-top: 14px">' + ''.join(f'<button class="chip{" chip-on" if on else ""}" style="height: 28px; padding: 0 10px; font-size: 12px">{x}</button>' for x, on in [('In app', True), ('Email', True)]) + '</div></div>')

    head = (f'<div style="display: flex; align-items: flex-end; gap: 16px; margin-bottom: 24px"><div style="flex: 1">'
            f'<h1 style="margin: 0; font-size: 28px; line-height: 34px; font-weight: 700">Good morning, Amit</h1>'
            f'<p class="tnum" style="margin: 4px 0 0; font-size: 14px; color: {t["text2"]}">Monday, 23 November · 4 things need you, 5 tasks due today</p></div>'
            f'<button class="btn-s" style="height: 38px; padding: 0 14px; font-size: 13px; gap: 8px; min-width: 240px; justify-content: flex-start; color: {t["muted"]}">{ic("search", 16)}Search or jump to…<span style="flex: 1"></span><kbd style="font-family: {FONT}; font-size: 11px; color: {t["text2"]}">⌘K</kbd></button>'
            f'<button class="btn-p" style="height: 38px; padding: 0 14px; font-size: 13px">{ic("compose", 16, "#FFFFFF", 2)}New message</button></div>')
    content = (f'<main class="scroll" style="flex: 1; min-width: 0; overflow-y: auto; padding: 32px 40px">'
               f'<div style="max-width: 1240px; margin: 0 auto">{head}'
               f'<div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start">'
               f'<div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 20px">{needs_card}{tasks_card}{catch_card}{threads_card}</div>'
               f'<div style="flex: 1 1 320px; max-width: 360px; display: flex; flex-direction: column; gap: 20px">{week}{digest}</div></div></div></main>')
    return shell(t, rail(t, 'Home') + content, 'Connect · Home' + (' (dark)' if t['name'] == 'dark' else ''))


# ---------------- Search palette ----------------
def palette():
    t = LIGHT
    def item(icon_html, label, sub='', right='', on=False):
        return (f'<div role="option" aria-selected="{"true" if on else "false"}" class="row" style="gap: 12px; height: 42px; padding: 0 12px; {"background: " + t["tint"] if on else ""}">'
                f'{icon_html}<span style="flex: 1; min-width: 0; font-size: 14px; font-weight: 600; color: {t["text"]}">{label}<span style="font-weight: 400; color: {t["text2"]}; margin-left: 8px; font-size: 13px">{sub}</span></span>{right}</div>')
    grp = lambda s: f'<div style="padding: 12px 12px 4px; font-size: 11px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: {t["text2"]}">{s}</div>'
    sq = lambda icon: f'<span style="width: 28px; height: 28px; border-radius: 8px; background: {t["hover"]}; color: {t["text2"]}; display: flex; align-items: center; justify-content: center">{ic(icon, 15)}</span>'
    kb = lambda k: f'<kbd style="font-family: {FONT}; font-size: 11px; font-weight: 600; color: {t["text2"]}; padding: 2px 6px; border-radius: 6px; border: 1px solid {t["border2"]}; background: {t["surface"]}">{k}</kbd>'
    enter = f'<span style="font-size: 12px; color: {t["brandText"]}; font-weight: 600">Jump ↵</span>'
    pal = (f'<div role="dialog" aria-modal="true" aria-label="Search and command palette" style="width: 640px; border-radius: 18px; background: {t["surface"]}; border: 1px solid {t["border"]}; box-shadow: 0 24px 64px rgba(20,24,36,.22), 0 2px 8px rgba(20,24,36,.08); overflow: hidden">'
           f'<div style="display: flex; align-items: center; gap: 12px; padding: 0 18px; height: 60px; border-bottom: 1px solid {t["border"]}">{ic("search", 20, t["text2"])}'
           f'<label class="sr" for="palq">Search</label><input id="palq" placeholder="Search messages, people, channels, or type a command" style="flex: 1; border: 0; outline: none; background: transparent; font-size: 16px">{kb("Esc")}</div>'
           f'<div role="listbox" aria-label="Suggestions" style="padding: 6px 8px 8px; max-height: 520px">'
           + grp('Recent searches')
           + item(sq('clock'), 'GST note', 'in #product-launch', '', True)
           + item(sq('clock'), 'pricing-table-mobile.pdf')
           + item(sq('clock'), 'from:Ravi in:#frontend', 'has:link')
           + grp('Jump to')
           + item(avatar(t, 'priya', 28, 'online'), 'Priya Sharma', 'Product Manager', enter.replace('Jump ↵', ''))
           + item(avatar(t, 'ravi', 28, 'online'), 'Ravi Kumar', 'Frontend Engineer')
           + item(f'<span style="width: 28px; height: 28px; border-radius: 8px; background: {t["tint"]}; color: {t["brandText"]}; display: flex; align-items: center; justify-content: center">{ic("hash", 15, t["brandText"], 2)}</span>', 'design-review', '2 mentions')
           + item(f'<span style="width: 28px; height: 28px; border-radius: 8px; background: {t["tint"]}; color: {t["brandText"]}; display: flex; align-items: center; justify-content: center">{ic("hash", 15, t["brandText"], 2)}</span>', 'support-escalations', '5 unread')
           + grp('Actions')
           + item(sq('newtask'), 'Create task', '', kb('⌘') + kb('T'))
           + item(sq('smile'), 'Set status', '', kb('⌘') + kb('⇧') + kb('S'))
           + item(sq('pause'), 'Pause notifications', '', kb('⌘') + kb('⇧') + kb('P'))
           + '</div>'
           f'<div style="display: flex; align-items: center; gap: 16px; padding: 10px 18px; border-top: 1px solid {t["border"]}; background: {t["well"]}; font-size: 12px; color: {t["text2"]}">'
           f'<span style="display: inline-flex; gap: 4px; align-items: center">{kb("↑")}{kb("↓")} navigate</span><span style="display: inline-flex; gap: 4px; align-items: center">{kb("↵")} open</span>'
           f'<span style="display: inline-flex; gap: 4px; align-items: center">{kb("⇧")}{kb("↵")} all results</span><span style="flex: 1"></span><span>Type <strong>&gt;</strong> for commands</span></div></div>')
    under = app_body(t)
    body = (f'<div style="position: relative; height: 900px; font-family: {FONT}; color: {t["text"]}; font-size: 14px; line-height: 20px; overflow: hidden">{under}'
            f'<div style="position: absolute; inset: 0; background: rgba(20,24,36,.38); display: flex; justify-content: center; align-items: flex-start; padding-top: 110px">{pal}</div></div>')
    return page('Connect · Search palette', body, state_css(t), PROPS)


# ---------------- Search results ----------------
def results():
    t = LIGHT
    mk = lambda s: f'<mark style="background: #FFE9A8; color: {t["text"]}; border-radius: 3px; padding: 0 2px">{s}</mark>'
    tabs = ''.join(
        f'<button class="tab{" tab-on" if on else ""}" role="tab" aria-selected="{"true" if on else "false"}" style="height: 42px; font-size: 14px">{lab}'
        f'<span class="tnum" style="font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: {t["tint"] if on else t["hover"]}; color: {t["brandText"] if on else t["text2"]}">{n}</span></button>'
        for lab, n, on in [('Messages', '24', True), ('Files', '6', False), ('People', '2', False), ('Channels', '3', False), ('Tasks', '5', False)])

    def fchip(label, value=None):
        if value:
            return (f'<button class="chip chip-on" aria-haspopup="listbox" style="height: 32px; padding: 0 8px 0 12px; font-size: 13px">{label}: {value}'
                    f'<span aria-label="Clear {label} filter" style="display: flex">{ic("x", 14, "currentColor", 2)}</span></button>')
        return f'<button class="chip" aria-haspopup="listbox" style="height: 32px; padding: 0 10px 0 12px; font-size: 13px">{label}{ic("down", 14, "currentColor", 2)}</button>'

    def res(ch, date, who, time, text, ctx=None, attach=''):
        c = (f'<div style="display: flex; gap: 10px; opacity: .7; margin-bottom: 8px; font-size: 13px; color: {t["text2"]}"><span style="width: 32px"></span>{ctx}</div>' if ctx else '')
        return (f'<article style="background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 14px; padding: 14px 16px">'
                f'<div style="display: flex; align-items: center; gap: 8px; margin-bottom: 10px; font-size: 12px; color: {t["text2"]}">{ic("hash", 13, t["text2"], 2)}<strong style="color: {t["text"]}; font-weight: 600">{ch}</strong><span>·</span><span class="tnum">{date}</span>'
                f'<span style="flex: 1"></span><a href="#" style="font-size: 13px; font-weight: 700; display: inline-flex; align-items: center; gap: 4px">Jump to message{ic("right", 14, t["brandText"], 2)}</a></div>{c}'
                f'<div style="display: flex; gap: 10px">{avatar(t, who, 32)}<div style="flex: 1; min-width: 0">{name_line(t, PEOPLE[who][0], time)}'
                f'<div style="font-size: 14px; line-height: 21px">{text}</div>{attach}</div></div></article>')
    results_ = (
        res('product-launch', 'Yesterday', 'ravi', '7:05 PM', f'Looks good. One concern: the GST note under Business is easy to miss. {mention(t, "Amit")} can we move it above the CTA on the {mk("pricing")} page?',
            ctx='<strong>Priya Sharma:</strong> Latest draft is attached — feedback by tomorrow EOD please.')
        + res('frontend', '18 Nov', 'ravi', '3:12 PM', f'Shipped the new {mk("pricing")} toggle (monthly ↔ yearly). Yearly shows the 2-months-free badge.')
        + res('product-launch', '16 Nov', 'ravi', '11:48 AM', f'Draft copy for the {mk("pricing")} FAQ is in the doc — mostly GST and invoice questions.',
              attach=f'<div style="margin-top: 8px">{file_attach(t, "pricing-faq-draft.pdf", "PDF · 210 KB")}</div>')
        + res('design-review', '12 Nov', 'ravi', '5:30 PM', f'Can we try a softer card style for the {mk("pricing")} tiers? Current one feels heavy next to the hero.')
    )
    side = (panel(t, f'<div style="padding: 16px"><h3 style="margin: 0 0 10px; font-size: 13px; font-weight: 700; color: {t["text2"]}; letter-spacing: .04em; text-transform: uppercase">Files</h3>'
                     + ''.join(f'<div class="row" style="gap: 10px; padding: 7px 6px"><span style="width: 32px; height: 32px; border-radius: 8px; background: {bg}; color: {fg}; display: flex; align-items: center; justify-content: center">{ic(i, 15, fg)}</span>'
                               f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="font-size: 13px; font-weight: 600">{n}</span><span style="font-size: 12px; color: {t["muted"]}">{m}</span></span></div>'
                               for i, n, m, bg, fg in [('image', f'{mk("pricing")}-page-v3.png', 'Priya · 1.2 MB', t['tint'], t['brandText']),
                                                       ('file', f'{mk("pricing")}-table-mobile.pdf', 'Ananya · 840 KB', t['dangerTint'], t['danger']),
                                                       ('file', f'{mk("pricing")}-faq-draft.pdf', 'Ravi · 210 KB', t['dangerTint'], t['danger'])])
                     + f'<a href="#" style="display: block; font-size: 13px; font-weight: 700; margin-top: 8px">All 6 files</a></div>')
            + '<div style="height: 16px"></div>'
            + panel(t, f'<div style="padding: 16px"><h3 style="margin: 0 0 10px; font-size: 13px; font-weight: 700; color: {t["text2"]}; letter-spacing: .04em; text-transform: uppercase">Channels</h3>'
                       + ''.join(f'<div class="row" style="gap: 10px; padding: 7px 6px">{ic("hash", 16, t["text2"], 2)}<span style="flex: 1; font-size: 13px; font-weight: 600">{n}</span><span class="tnum" style="font-size: 12px; color: {t["muted"]}">{m}</span></div>'
                                 for n, m in [(f'{mk("pricing")}-experiments', '9 members'), ('product-launch', '12 members')]) + '</div>'))
    main_ = (f'<main class="scroll" style="flex: 1; min-width: 0; overflow-y: auto">'
             f'<div style="background: {t["surface"]}; border-bottom: 1px solid {t["border"]}; padding: 20px 40px 0">'
             f'<div style="max-width: 1240px; margin: 0 auto">'
             f'<div style="display: flex; align-items: center; gap: 12px"><label class="sr" for="sq">Search</label>'
             f'<div style="flex: 1; position: relative; display: flex; align-items: center"><span style="position: absolute; left: 14px; display: flex; color: {t["text2"]}">{ic("search", 18)}</span>'
             f'<input id="sq" class="field" value="pricing" style="width: 100%; height: 44px; padding: 0 14px 0 42px; font-size: 15px; border-color: {t["brand"]}; box-shadow: 0 0 0 3px {t["tint"]}"></div>'
             f'<button class="btn-g" style="height: 44px; padding: 0 14px; font-size: 13px">Close<kbd style="font-family: {FONT}; font-size: 11px; color: {t["text2"]}; padding: 2px 6px; border-radius: 6px; border: 1px solid {t["border2"]}">Esc</kbd></button></div>'
             f'<div role="tablist" aria-label="Result types" style="display: flex; gap: 26px; margin-top: 12px">{tabs}</div></div></div>'
             f'<div style="max-width: 1240px; margin: 0 auto; padding: 20px 40px 40px">'
             f'<div role="group" aria-label="Filters" style="display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 16px">'
             + fchip('From', 'Ravi Kumar') + fchip('In') + fchip('Date') + fchip('Has')
             + f'<button class="chip" aria-pressed="false" style="height: 32px; padding: 0 12px; font-size: 13px">{ic("at", 14, "currentColor", 2)}Mentions me</button>'
             + f'<span style="flex: 1"></span><span class="tnum" style="font-size: 13px; color: {t["text2"]}">4 of 24 results from Ravi Kumar</span>'
             f'<button class="btn-g" style="height: 32px; padding: 0 10px; font-size: 13px">Most relevant{ic("down", 14, "currentColor", 2)}</button></div>'
             f'<div style="display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start"><div style="flex: 999 1 560px; min-width: 0; display: flex; flex-direction: column; gap: 12px">{results_}</div>'
             f'<aside aria-label="Other matches" style="flex: 1 1 300px; max-width: 340px">{side}</aside></div></div></main>')
    return shell(t, rail(t, 'None') + main_, 'Connect · Search results')


# ---------------- Activity ----------------
def activity():
    t = LIGHT
    def tb(icon, col, emoji=None):
        inner = f'<span style="font-size: 10px">{emoji}</span>' if emoji else ic(icon, 11, '#FFFFFF', 2.4)
        bg = t['surface'] if emoji else col
        return (f'<span style="position: absolute; right: -4px; bottom: -4px; width: 20px; height: 20px; border-radius: 50%; background: {bg}; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 0 2px {t["surface"]}">{inner}</span>')

    def it(av_html, badge, html, snippet, time, unread=False, on=False):
        cls = 'row row-on' if on else 'row'
        dot = f'<span aria-label="Unread" style="width: 8px; height: 8px; border-radius: 50%; background: {t["brand"]}; flex: 0 0 8px; margin-top: 6px"></span>' if unread else '<span style="width: 8px; flex: 0 0 8px"></span>'
        return (f'<button class="{cls}" style="align-items: flex-start; gap: 12px; padding: 12px">{dot}<span style="position: relative; display: inline-flex">{av_html}{badge}</span>'
                f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px"><span style="display: flex; gap: 8px; align-items: baseline">'
                f'<span style="flex: 1; font-size: 14px; color: {t["text"]}; font-weight: {500 if unread else 400}">{html}</span><span class="tnum" style="font-size: 12px; color: {t["muted"]}">{time}</span></span>'
                f'<span style="font-size: 13px; color: {t["text2"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{snippet}</span></span></button>')
    app_av = f'<span role="img" aria-label="Webhooks app" style="width: 36px; height: 36px; border-radius: 10px; background: #141824; color: #FFFFFF; display: flex; align-items: center; justify-content: center">{ic("code", 18, "#FFFFFF", 2)}</span>'
    gl = lambda s: f'<div style="padding: 14px 12px 4px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}">{s}</div>'
    blue = t['info']
    feed = (gl('Today')
            + it(avatar(t, 'ravi', 36), tb('at', t['brand']), '<strong>Ravi Kumar</strong> mentioned you in <strong>#product-launch</strong>', '“@Amit can we move the GST note above the CTA?”', '7:05 PM', True, True)
            + it(avatar(t, 'priya', 36), tb('tasks', blue), '<strong>Priya Sharma</strong> assigned you <strong>CX-160</strong>', 'Review launch checklist · Due today 6:00 PM', '8:40 AM', True)
            + it(avatar(t, 'karan', 36), tb('reply', '#0E7C6B'), '<strong>Karan Mehta</strong> replied to a thread you follow', '“Razorpay test checkout shows the tax line correctly now.”', '8:02 AM', True)
            + it(app_av, tb('alert', t['danger']), '<strong>Webhooks</strong> · Deploy failed for <strong>jdconnect-web</strong>', 'Build #482 on main · step “next build” exited with code 1', '7:48 AM')
            + gl('Yesterday')
            + it(avatar(t, 'ananya', 36), tb(None, None, '👍'), '<strong>Ananya Iyer</strong> and 3 others reacted to your message', '“I’ll review the final version Friday morning.”', '11:30 PM')
            + it(avatar(t, 'ravi', 36), tb('check', '#15803D'), '<strong>Ravi Kumar</strong> completed <strong>CX-131</strong>', 'Set up Razorpay test keys · Billing', '6:15 PM')
            + it(avatar(t, 'meera', 36), tb('edit', '#B45309'), '<strong>Meera Joshi</strong> changed the due date of <strong>CX-149</strong>', 'Sign off GST invoice template · Thu → Today', '4:02 PM'))
    chips = ''.join(f'<button class="chip{" chip-on" if on else ""}" aria-pressed="{"true" if on else "false"}" style="height: 28px; padding: 0 11px; font-size: 12px">{l}'
                    + (f'<span class="tnum" style="font-size: 11px; color: {t["brandText"] if on else t["muted"]}">{n}</span>' if n else '') + '</button>'
                    for l, n, on in [('All', '3', True), ('Mentions', '1', False), ('Tasks', '1', False), ('Reactions', '', False)])
    feed_panel = (f'<section aria-label="Activity" style="width: 460px; flex: 0 0 460px; display: flex; flex-direction: column; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; overflow: hidden; min-height: 0">'
                  f'<div style="padding: 16px 16px 12px; border-bottom: 1px solid {t["border"]}"><div style="display: flex; align-items: center; gap: 8px">'
                  f'<h1 style="margin: 0; flex: 1; font-size: 18px; font-weight: 700">Activity</h1>'
                  f'<button class="btn-g" style="height: 32px; padding: 0 10px; font-size: 13px">{ic("checks", 15, "currentColor", 2)}Mark all read</button>'
                  f'<button class="ib" aria-label="Notification settings" style="width: 32px; height: 32px">{ic("settings", 17)}</button></div>'
                  f'<div style="display: flex; gap: 6px; margin-top: 12px">{chips}</div></div>'
                  f'<div class="scroll" style="flex: 1; min-height: 0; overflow-y: auto; padding: 0 8px 8px">{feed}</div></section>')
    ctx = (f'<main style="flex: 1; min-width: 0; display: flex; flex-direction: column; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; overflow: hidden">'
           f'<div style="display: flex; align-items: center; gap: 10px; padding: 14px 20px; border-bottom: 1px solid {t["border"]}">'
           f'{ic("hash", 18, t["text2"], 2)}<div style="flex: 1"><div style="font-size: 16px; font-weight: 700">product-launch</div><div style="font-size: 12px; color: {t["text2"]}">Mention · Yesterday, 7:05 PM</div></div>'
           f'<button class="btn-s" style="height: 34px; padding: 0 12px; font-size: 13px">Jump to message{ic("right", 14, "currentColor", 2)}</button></div>'
           f'<div class="scroll" style="flex: 1; overflow-y: auto; padding: 16px 24px; background: {t["well"]}">'
           + incoming(t, 'priya', '6:45 PM', [bubble_in(t, 'Latest draft is attached — feedback by tomorrow EOD please.')])
           + f'<div style="border-radius: 12px; background: {t["tint"]}; padding: 2px 8px; margin: 4px -8px">'
           + incoming(t, 'ravi', '7:05 PM', [bubble_in(t, f'Looks good. One concern: the GST note under Business is easy to miss. {mention(t, "Amit")} can we move it above the CTA?')], 'online',
                      after=reactions(t, [('👀', 1, False)]))
           + '</div>'
           + incoming(t, 'ananya', '7:20 PM', [bubble_in(t, 'Agree. I can also bump it to 13px so it passes contrast.')])
           + '</div>'
           f'<div style="padding: 12px 20px 16px; background: {t["well"]}"><div class="composer" style="display: flex; align-items: center; gap: 8px; border: 1px solid {t["border2"]}; border-radius: 14px; background: {t["surface"]}; padding: 6px 6px 6px 14px">'
           f'<label class="sr" for="actreply">Reply to Ravi Kumar</label><input id="actreply" placeholder="Reply to Ravi…" style="flex: 1; border: 0; outline: none; background: transparent; font-size: 14px; height: 32px">'
           f'<button class="btn-s" style="height: 32px; padding: 0 10px; font-size: 12px">{ic("newtask", 14)}Create task</button>'
           f'<button class="btn-p" aria-label="Send" style="height: 32px; width: 36px">{ic("send", 15, "#FFFFFF", 2)}</button></div></div></main>')
    return shell(t, rail(t, 'Activity') + f'<div style="flex: 1; min-width: 0; display: flex; gap: 12px; padding: 12px">{feed_panel}{ctx}</div>', 'Connect · Activity')


if __name__ == '__main__':
    import sys
    o = sys.argv[1]
    for n, s in [('Thread', thread()), ('Home', home(LIGHT)), ('HomeDark', home(DARK)), ('SearchPalette', palette()), ('SearchResults', results()), ('Activity', activity())]:
        open(f'{o}/{n}.dc.html', 'w').write(s)

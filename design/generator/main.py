from parts import *


def rail(t, active='Chats', leads=False):
    def item(icon, label, on=False, badge=None):
        cls = 'rail rail-on' if on else 'rail'
        b = ''
        if badge:
            b = (f'<span style="position: absolute; top: 3px; right: 2px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; '
                 f'background: {"#C42B2B" if t["name"]=="light" else "#D93A3A"}; color: #FFFFFF; font-size: 10px; font-weight: 700; display: flex; align-items: center; justify-content: center; '
                 f'box-shadow: 0 0 0 2px {t["surface"]}" class="tnum">{badge}</span>')
        cur = ' aria-current="page"' if on else ''
        return (f'<button class="{cls}" title="{label}" aria-label="{label}"{cur} style="width: 44px; height: 44px">{ic(icon, 21)}{b}</button>')
    return (f'<nav aria-label="Primary" class="railnav" style="width: 64px; flex: 0 0 64px; display: flex; flex-direction: column; align-items: center; gap: 6px; '
            f'padding: 14px 0 16px; background: {t["surface"]}; border-right: 1px solid {t["border"]}">'
            f'<button aria-label="Switch organisation: JD Fusion" title="JD Fusion" style="position: relative; width: 40px; height: 40px; border-radius: 12px; '
            f'background: linear-gradient(135deg,#1D4ED8,#60A5FA); color: #FFFFFF; font-size: 14px; font-weight: 800; display: flex; align-items: center; justify-content: center">JD'
            f'<span class="tnum" style="position: absolute; top: -5px; right: -6px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: {t["brand"]}; '
            f'color: #FFFFFF; font-size: 10px; font-weight: 700; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 0 2px {t["surface"]}">2</span></button>'
            f'<span aria-hidden="true" style="width: 28px; height: 1px; background: {t["border"]}; margin: 8px 0"></span>'
            f'{item("home", "Home", active=="Home")}{item("chat", "Chats", active=="Chats")}{item("tasks", "Tasks", active=="Tasks", badge="4")}{item("target", "Leads", active=="Leads", badge=None if active=="Leads" else "5") if leads else ""}{item("bell", "Activity", active=="Activity", badge=None if active=="Activity" else "3")}'
            f'{item("users", "People", active=="People")}{item("apps", "Apps", active=="Apps")}'
            f'<span style="flex: 1"></span>{item("help", "Help")}{item("settings", "Settings")}'
            f'<button aria-label="Your status: Available. Open status menu" title="Amit Srivastav · Available" style="margin-top: 6px; border-radius: 50%">{avatar(t, "amit", 36, "online")}</button>'
            f'</nav>')


def conv_list(t):
    S = t
    def sec(label, open_=True, action=True):
        return (f'<div style="display: flex; align-items: center; gap: 4px; padding: 14px 6px 4px">'
                f'<button style="display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {S["text2"]}" aria-expanded="{"true" if open_ else "false"}">'
                f'{ic("down" if open_ else "right", 14, S["text2"], 2)}{label}</button><span style="flex: 1"></span>'
                + (f'<button class="ib" aria-label="Add to {label}" style="width: 24px; height: 24px; border-radius: 7px">{ic("plus", 15)}</button>' if action else '') + '</div>')

    def ch(name, unread=False, mention=None, on=False, muted=False):
        cls = 'row row-on' if on else 'row'
        col = S['brandText'] if on else (S['text'] if unread else S['text2'])
        fw = 700 if (unread or on) else 500
        badge = count(S, mention) if mention else ''
        cur = ' aria-current="true"' if on else ''
        return (f'<button class="{cls}"{cur} style="gap: 8px; height: 34px; padding: 0 8px; color: {col}">'
                f'{ic("hash", 16, S["brandText"] if on else S["muted"], 1.8)}'
                f'<span style="flex: 1; font-size: 14px; font-weight: {fw}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span>{badge}</button>')

    def dm(key, preview, time, presence, unread=None, typing_=False, you=False):
        nm = PEOPLE[key][0]
        bold = unread is not None
        prev = (f'<span style="color: {S["brandText"]}; font-weight: 600">typing…</span>' if typing_ else
                (f'<span style="color: {S["muted"]}">You: </span>' if you else '') + preview)
        badge = count(S, unread) if unread else ''
        return (f'<button class="row" style="gap: 10px; padding: 7px 8px">{avatar(S, key, 32, presence, ring=S["surface"])}'
                f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px">'
                f'<span style="display: flex; align-items: baseline; gap: 6px"><span style="flex: 1; font-size: 14px; font-weight: {700 if bold else 600}; color: {S["text"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{nm}</span>'
                f'<span class="tnum" style="font-size: 11px; color: {S["brandText"] if bold else S["muted"]}; font-weight: {700 if bold else 500}">{time}</span></span>'
                f'<span style="display: flex; align-items: center; gap: 6px"><span style="flex: 1; font-size: 13px; color: {S["text"] if bold else S["text2"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{prev}</span>{badge}</span>'
                f'</span></button>')

    def grp(name, keys, preview, time):
        return (f'<button class="row" style="gap: 10px; padding: 7px 8px"><span style="width: 32px; display: inline-flex; justify-content: center">{stack(S, keys[:2], 22)}</span>'
                f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px">'
                f'<span style="display: flex; gap: 6px"><span style="flex: 1; font-size: 14px; font-weight: 600; color: {S["text"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{name}</span><span class="tnum" style="font-size: 11px; color: {S["muted"]}">{time}</span></span>'
                f'<span style="font-size: 13px; color: {S["text2"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{preview}</span></span></button>')

    chips = ''.join(
        f'<button class="chip{" chip-on" if on else ""}" aria-pressed="{"true" if on else "false"}" style="height: 28px; padding: 0 11px; font-size: 12px">{lab}'
        + (f'<span class="tnum" style="font-size: 11px; color: {S["brandText"] if on else S["muted"]}">{n}</span>' if n else '') + '</button>'
        for lab, n, on in [('All', '', True), ('Unread', '6', False), ('Mentions', '2', False), ('Threads', '', False)])

    onboarding = (f'<div style="margin: 8px 12px 12px; padding: 14px; border-radius: 14px; background: {S["tint"]}; position: relative">'
                  f'<button class="ib" aria-label="Dismiss setup checklist" style="position: absolute; top: 8px; right: 8px; width: 26px; height: 26px; border-radius: 8px">{ic("x", 15)}</button>'
                  f'<div style="font-size: 14px; font-weight: 700; color: {S["text"]}">Set up Connect</div>'
                  f'<div class="tnum" style="font-size: 12px; color: {S["text2"]}; margin-top: 2px">3 of 5 done</div>'
                  f'<div role="progressbar" aria-valuenow="60" aria-valuemin="0" aria-valuemax="100" aria-label="Setup progress" style="height: 6px; border-radius: 999px; background: {S["surface"]}; margin: 10px 0 12px; overflow: hidden">'
                  f'<span style="display: block; width: 60%; height: 100%; border-radius: 999px; background: {S["brand"]}"></span></div>'
                  f'<div style="display: flex; align-items: center; gap: 8px; font-size: 13px; color: {S["text"]}">{ic("circle", 16, S["brandText"], 2)}<span style="flex: 1">Invite your teammates</span>'
                  f'<a href="#" style="font-weight: 700; font-size: 13px">Invite</a></div></div>')

    return (f'<aside aria-label="Conversations" class="convlist" style="width: 280px; flex: 0 0 280px; display: flex; flex-direction: column; background: {S["surface"]}; '
            f'border: 1px solid {S["border"]}; border-radius: 16px; overflow: hidden; min-height: 0">'
            f'<div style="padding: 16px 16px 10px; display: flex; align-items: center; gap: 8px">'
            f'<h2 style="margin: 0; flex: 1; font-size: 18px; line-height: 24px; font-weight: 700; color: {S["text"]}">Chats</h2>'
            f'<button class="ib" aria-label="New message" title="New message" style="width: 34px; height: 34px">{ic("compose", 18)}</button></div>'
            f'<div style="padding: 0 16px">'
            f'<label class="sr" for="convsearch-{S["name"]}">Search or jump to</label>'
            f'<div style="position: relative; display: flex; align-items: center">'
            f'<span style="position: absolute; left: 11px; color: {S["muted"]}; display: flex">{ic("search", 16)}</span>'
            f'<input id="convsearch-{S["name"]}" class="field" placeholder="Search or jump to…" style="width: 100%; height: 38px; padding: 0 52px 0 34px; font-size: 13px; background: {S["well"]}">'
            f'<kbd style="position: absolute; right: 8px; font-family: {FONT}; font-size: 11px; font-weight: 600; color: {S["text2"]}; padding: 2px 6px; border-radius: 6px; border: 1px solid {S["border2"]}; background: {S["surface"]}">⌘K</kbd></div>'
            f'<div role="group" aria-label="Filter conversations" style="display: flex; gap: 6px; margin-top: 12px; flex-wrap: wrap">{chips}</div></div>'
            f'<div class="scroll" style="flex: 1; min-height: 0; overflow-y: auto; padding: 4px 10px 8px">'
            f'{sec("Pinned", action=False)}'
            f'{ch("product-launch", True, None, True)}'
            f'{dm("meera", "Can we sync on Q1 hiring plan?", "9:52", "busy")}'
            f'{sec("Channels")}'
            f'{ch("general")}{ch("design-review", True, "2")}{ch("frontend", True)}{ch("support-escalations", True, "5")}{ch("random")}'
            f'{sec("Direct messages")}'
            f'{dm("ananya", "", "now", "online", "1", typing_=True)}'
            f'{dm("ravi", "On it — will share the draft by EOD", "10:31", "online", "2")}'
            f'{dm("karan", "Thanks, merged!", "Yesterday", "away", you=True)}'
            f'{dm("neha", "Invoice for Nov is in the finance folder", "Mon", "offline")}'
            f'{sec("Groups")}'
            f'{grp("Launch core team", ["priya", "ravi"], "Priya: Standup moved to 11:30", "8:05")}'
            f'{grp("Frontend guild", ["arjun", "sneha"], "Sneha: New lint rules are live", "Sun")}'
            f'</div>{onboarding}</aside>')


def header(t):
    S = t
    tabs = ''.join(
        f'<button class="tab{" tab-on" if on else ""}" role="tab" aria-selected="{"true" if on else "false"}" style="height: 40px; font-size: 13px; padding: 0 2px">{lab}'
        + (f'<span class="tnum" style="font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: {S["hover"]}; color: {S["text2"]}">{n}</span>' if n else '') + '</button>'
        for lab, n, on in [('Messages', '', True), ('Tasks', '12', False), ('Files', '', False), ('Pins', '3', False)])
    return (f'<header style="padding: 14px 20px 0; border-bottom: 1px solid {S["border"]}">'
            f'<div style="display: flex; align-items: center; gap: 12px">'
            f'<div style="flex: 1; min-width: 0">'
            f'<h1 style="margin: 0; display: flex; align-items: center; gap: 6px; font-size: 18px; line-height: 24px; font-weight: 700; color: {S["text"]}">'
            f'{ic("hash", 19, S["text2"], 2)}product-launch<button class="ib" aria-label="Channel options" style="width: 24px; height: 24px; border-radius: 7px">{ic("down", 15, S["text2"], 2)}</button></h1>'
            f'<p style="margin: 2px 0 0; font-size: 13px; color: {S["text2"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">Launch on Mon, 30 Nov · pricing page, docs and GTM checklist</p></div>'
            f'<button class="row" aria-label="12 members" style="width: auto; gap: 6px; padding: 4px 8px 4px 4px">{stack(S, ["priya", "ravi", "ananya"], 26)}'
            f'<span class="tnum" style="font-size: 13px; font-weight: 600; color: {S["text2"]}">12</span></button>'
            f'<span style="display: flex; gap: 2px">'
            f'<button class="ib" aria-label="Search in channel" title="Search in channel" style="width: 36px; height: 36px">{ic("search", 18)}</button>'
            f'<button class="ib" aria-label="Pinned messages" title="Pinned" style="width: 36px; height: 36px">{ic("pin", 18)}</button>'
            f'<button class="ib" aria-label="Add people" title="Add people" style="width: 36px; height: 36px">{ic("userplus", 18)}</button>'
            f'<button class="ib ib-on" aria-label="Hide details panel" aria-pressed="true" title="Details" style="width: 36px; height: 36px">{ic("panel", 18)}</button></span></div>'
            f'<div role="tablist" aria-label="Channel views" style="display: flex; gap: 22px; margin-top: 8px">{tabs}</div></header>')


def messages(t):
    S = t
    priya1 = incoming(S, 'priya', '6:42 PM', [
        bubble_in(S, 'Quick status: the pricing page copy is the last blocker for Monday. Everything else is green.'),
    ], first=True)
    priya2 = incoming(S, 'priya', '', [
        bubble_in(S, 'Latest draft is attached — feedback by tomorrow EOD please.'),
        image_attach(S, 'pricing-page-v3.png', '1.2 MB'),
    ], first=False, after=reactions(S, [('👍', 4, True), ('🎉', 2, False)]) + thread_summary(S, ['ravi', 'ananya', 'karan'], 4, '2h ago'))
    ravi = incoming(S, 'ravi', '7:05 PM', [
        bubble_in(S, f'Looks good. One concern: the GST note under Business is easy to miss. {mention(S, "Amit")} can we move it above the CTA?'),
        link_preview(S, 'jdconnect.in', 'Showing GST-inclusive prices clearly', 'Why Indian buyers expect the tax line before the checkout button.'),
    ], presence='online')
    sysm = system_msg(S, '<strong style="font-weight: 600">Priya Sharma</strong> added <strong style="font-weight: 600">Ananya Iyer</strong> to #product-launch', '7:10 PM')
    priya3 = incoming(S, 'priya', '7:12 PM', [
        bubble_in(S, 'Tracking it as a task so it doesn’t slip:'),
        task_card(S, 'CX-142', 'Finalise pricing page copy', 'ravi', 'Due Fri', 'soon', 'High', 'progress', ['Mark done', 'Open']),
    ])
    ananya = incoming(S, 'ananya', '10:18 AM', [
        bubble_in(S, 'Morning! The Free / Standard / Business comparison now fits on mobile without sideways scrolling.'),
        file_attach(S, 'pricing-table-mobile.pdf', 'PDF · 840 KB'),
    ], presence='online')
    me = outgoing(S, '10:24 AM', [
        quote(S, 'Ravi Kumar', 'Looks good. One concern: the GST note under Business is easy to miss…') +
        '<div>Agreed — moving the GST note above the CTA. Ravi, can you update the copy by Thursday?</div>',
        'I’ll review the final version Friday morning.',
    ], status='read')
    return (f'<div class="scroll" style="flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column-reverse; background: {S["well"]}">'
            f'<div role="log" aria-label="Messages in #product-launch" style="padding: 8px 24px 12px; display: flex; flex-direction: column; gap: 6px">'
            f'{date_divider(S, "Yesterday")}{priya1}{priya2}{ravi}{sysm}{priya3}'
            f'{date_divider(S, "Today")}{new_divider(S)}{ananya}{me}</div></div>')


def composer(t):
    S = t
    tb = lambda i, l: f'<button class="ib" aria-label="{l}" title="{l}" style="width: 30px; height: 30px; border-radius: 8px">{ic(i, 16)}</button>'
    sep = f'<span aria-hidden="true" style="width: 1px; height: 18px; background: {S["border"]}; margin: 0 4px"></span>'
    return (f'<div style="padding: 6px 20px 16px; background: {S["well"]}">'
            f'<div style="padding: 0 4px 6px">{typing(S, "<strong style=\"font-weight: 600\">Ananya</strong> is typing…")}</div>'
            f'<div class="composer" style="border: 1px solid {S["border2"]}; border-radius: 14px; background: {S["raised"] if S["name"]=="dark" else S["surface"]}; transition: box-shadow .12s">'
            f'<div role="toolbar" aria-label="Formatting" style="display: flex; align-items: center; gap: 2px; padding: 6px 8px 0">'
            f'{tb("bold", "Bold")}{tb("italic", "Italic")}{tb("strike", "Strikethrough")}{sep}{tb("link", "Link")}{tb("list", "Bulleted list")}{tb("code", "Code")}</div>'
            f'<label class="sr" for="composer-{S["name"]}">Message #product-launch</label>'
            f'<textarea id="composer-{S["name"]}" rows="1" placeholder="Message #product-launch" style="display: block; width: 100%; border: 0; outline: none; resize: none; background: transparent; padding: 8px 14px 6px; font-size: 14px; line-height: 20px; height: 36px"></textarea>'
            f'<div style="display: flex; align-items: center; gap: 2px; padding: 0 8px 8px">'
            f'{tb("plus", "Attach")}{tb("smile", "Emoji")}{tb("at", "Mention someone")}{tb("slash", "Commands")}<span style="flex: 1"></span>'
            f'{tb("newtask", "Create task")}{tb("clock", "Schedule send")}{sep}'
            f'<button class="btn-p" style="height: 32px; padding: 0 12px 0 10px; font-size: 13px">{ic("send", 15, "#FFFFFF", 2)}Send</button></div></div></div>')


def details(t):
    S = t
    lab = lambda s: f'<h3 style="margin: 0 0 8px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {S["text2"]}">{s}</h3>'
    sec = lambda inner: f'<section style="padding: 16px 20px; border-top: 1px solid {S["border"]}">{inner}</section>'
    kv = lambda icon, k, v: (f'<div style="display: flex; align-items: center; gap: 10px; padding: 5px 0; font-size: 13px">{ic(icon, 16, S["muted"])}'
                              f'<span style="width: 84px; color: {S["text2"]}">{k}</span><span style="flex: 1; min-width: 0; color: {S["text"]}; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">{v}</span></div>')

    def task_row(num, title, due, kind):
        return (f'<div style="display: flex; align-items: center; gap: 10px; padding: 7px 0">'
                f'<button aria-label="Mark {num} done" style="width: 18px; height: 18px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px {S["border2"]}; flex: 0 0 18px"></button>'
                f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="font-size: 13px; font-weight: 600; color: {S["text"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</span>'
                f'<span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {S["muted"]}">{num}</span></span>{pill(S, due, kind)}</div>')

    chips = ''.join(f'<a href="#" class="chip" style="height: 28px; padding: 0 10px; font-size: 12px; text-decoration: none">#{c}</a>'
                    for c in ['product-launch', 'frontend', 'design-review', 'random'])
    return (f'<aside aria-label="Profile details" class="details scroll" style="width: 340px; flex: 0 0 340px; background: {S["surface"]}; border: 1px solid {S["border"]}; '
            f'border-radius: 16px; overflow-y: auto; min-height: 0; display: flex; flex-direction: column">'
            f'<div style="display: flex; align-items: center; padding: 12px 12px 12px 20px"><h2 style="margin: 0; flex: 1; font-size: 15px; font-weight: 700; color: {S["text"]}">Profile</h2>'
            f'<button class="ib" aria-label="Close details" style="width: 32px; height: 32px">{ic("x", 17)}</button></div>'
            f'<div style="margin: 0 12px; height: 88px; border-radius: 14px; background: {S["banner"]}"></div>'
            f'<div style="padding: 0 20px 16px; margin-top: -36px">'
            f'<span style="display: inline-flex; border-radius: 50%; box-shadow: 0 0 0 4px {S["surface"]}">{avatar(S, "ravi", 72, "online", ring=S["surface"])}</span>'
            f'<div style="margin-top: 10px; font-size: 20px; line-height: 26px; font-weight: 700; color: {S["text"]}">Ravi Kumar</div>'
            f'<div style="font-size: 13px; color: {S["text2"]}; margin-top: 2px">Frontend Engineer · Product team</div>'
            f'<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px">'
            f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px; background: {S["successTint"]}; color: {S["success"]}; font-size: 12px; font-weight: 700">'
            f'<span style="width: 7px; height: 7px; border-radius: 50%; background: {S["online"]}"></span>Available</span>'
            f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px; background: {S["hover"]}; color: {S["text"]}; font-size: 12px; font-weight: 600">🏗️ Shipping the pricing page</span></div>'
            f'<div class="tnum" style="display: flex; align-items: center; gap: 6px; margin-top: 10px; font-size: 13px; color: {S["text2"]}">{ic("clock", 15, S["muted"])}4:12 PM local time (IST)</div>'
            f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin-top: 14px">'
            f'<button class="btn-p" style="height: 36px; font-size: 13px; gap: 6px">{ic("chat", 15, "#FFFFFF", 2)}Message</button>'
            f'<button class="btn-s" style="height: 36px; font-size: 13px; gap: 6px">{ic("newtask", 15)}Assign</button>'
            f'<button class="btn-s" style="height: 36px; font-size: 13px; gap: 6px">{ic("mail", 15)}Email</button></div></div>'
            + sec(lab('About') + f'<p style="margin: 0; font-size: 13px; line-height: 20px; color: {S["text"]}">Builds the marketing site and pricing flows. Ask me about Next.js, design tokens and accessibility.</p>')
            + sec(lab('Contact') + kv('mail', 'Email', f'<a href="#">ravi.kumar@jdfusion.in</a>') + kv('phone', 'Phone', '<span class="tnum">+91 98100 24680</span>'))
            + sec(lab('Organisation') + kv('building', 'Department', 'Product · Frontend')
                  + f'<div style="display: flex; align-items: center; gap: 10px; padding: 5px 0; font-size: 13px">{ic("users", 16, S["muted"])}<span style="width: 84px; color: {S["text2"]}">Reports to</span>'
                    f'<span style="display: inline-flex; align-items: center; gap: 8px; font-weight: 600; color: {S["text"]}">{avatar(S, "meera", 22)}Meera Joshi</span></div>')
            + sec(f'<div style="display: flex; align-items: baseline"><span style="flex: 1">{lab("Open tasks · 7")}</span><a href="#" style="font-size: 13px; font-weight: 700">View all</a></div>'
                  + task_row('CX-142', 'Finalise pricing page copy', 'Due Fri', 'warning')
                  + task_row('CX-138', 'Fix mobile nav overflow', 'Overdue 2d', 'danger')
                  + task_row('CX-151', 'Add GST tooltip to checkout', 'Due 2 Dec', 'neutral'))
            + sec(lab('Shared channels') + f'<div style="display: flex; flex-wrap: wrap; gap: 6px">{chips}</div>')
            + '</aside>')


def app_body(t, right=None, active='Chats', center=None):
    right = right if right is not None else details(t)
    center = center if center is not None else header(t) + messages(t) + composer(t)
    return (f'<div style="height: 900px; display: flex; background: {t["bg"]}; font-family: {FONT}; color: {t["text"]}; font-size: 14px; line-height: 20px; overflow: hidden">'
            f'{rail(t, active)}'
            f'<div style="flex: 1; min-width: 0; display: flex; gap: 12px; padding: 12px">'
            f'{conv_list(t)}'
            f'<main style="flex: 1 1 520px; min-width: 0; display: flex; flex-direction: column; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; overflow: hidden">'
            f'{center}</main>'
            f'{right}</div></div>')


def build(t):
    body = app_body(t)
    title = 'Connect · #product-launch' + (' (dark)' if t['name'] == 'dark' else '')
    props = '{"$preview":{"width":1440,"height":900}}'
    return page(title, body, state_css(t), props)


if __name__ == '__main__':
    import sys
    out = sys.argv[1]
    open(f'{out}/Main.dc.html', 'w').write(build(LIGHT))
    open(f'{out}/MainDark.dc.html', 'w').write(build(DARK))

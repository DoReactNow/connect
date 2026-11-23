from kit import *

W, HH = 393, 852


def tabbar(t, active):
    items = [('home', 'Home'), ('chat', 'Chats'), ('tasks', 'Tasks'), ('bell', 'Activity'), ('users', 'You')]
    badges = {'Chats': '6', 'Activity': '3'}
    out = ''
    for i, l in items:
        on = l == active
        c = t['brandText'] if on else t['text2']
        b = (f'<span class="tnum" style="position: absolute; top: -4px; left: 50%; margin-left: 6px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: {"#C42B2B" if t["name"]=="light" else "#D93A3A"}; color: #FFFFFF; font-size: 10px; font-weight: 700; display: flex; align-items: center; justify-content: center">{badges[l]}</span>' if l in badges and not on else '')
        inner = avatar(t, 'amit', 26, 'online') if l == 'You' else ic(i, 24, c, 1.8 if not on else 2.1)
        out += (f'<a href="#" {"aria-current=" + chr(34) + "page" + chr(34) if on else ""} style="flex: 1; display: flex; flex-direction: column; align-items: center; gap: 3px; text-decoration: none; color: {c}; font-size: 11px; font-weight: {700 if on else 600}; padding-top: 8px">'
                f'<span style="position: relative; display: flex">{inner}{b}</span>{l}</a>')
    return f'<nav aria-label="Main" style="flex: 0 0 auto; display: flex; height: 84px; padding-bottom: 24px; background: {t["surface"]}; border-top: 1px solid {t["border"]}">{out}</nav>'


def mphone(t, inner, title, tab=None, bg=None):
    body = (f'<div style="width: {W}px; height: {HH}px; display: flex; flex-direction: column; background: {bg or t["bg"]}; font-family: {FONT}; color: {t["text"]}; font-size: 15px; line-height: 21px; overflow: hidden; position: relative">'
            f'<div style="flex: 1; min-height: 0; display: flex; flex-direction: column; padding-top: 44px">{inner}</div>{tabbar(t, tab) if tab else ""}</div>')
    return page(title, body, state_css(t), '{"$preview":{"width":%d,"height":%d}}' % (W, HH))


def topbar(t, title, left='', right='', subtitle=''):
    return (f'<header style="display: flex; align-items: center; gap: 10px; padding: 8px 16px 10px; background: {t["surface"]}">{left}'
            f'<div style="flex: 1; min-width: 0"><h1 style="margin: 0; font-size: 22px; line-height: 28px; font-weight: 800">{title}</h1>{("<div style=" + chr(34) + "font-size: 12px; color: " + t["text2"] + chr(34) + ">" + subtitle + "</div>") if subtitle else ""}</div>{right}</header>')


def orgbtn(t):
    return '<button aria-label="Switch organisation" style="width: 36px; height: 36px; border-radius: 11px; background: linear-gradient(135deg,#1D4ED8,#60A5FA); color: #FFFFFF; font-size: 13px; font-weight: 800; display: flex; align-items: center; justify-content: center">JD</button>'


def mib(t, icon, label, size=40):
    return f'<button class="ib" aria-label="{label}" style="width: {size}px; height: {size}px; border-radius: 12px">{ic(icon, 22)}</button>'


def back(t):
    return f'<button class="ib" aria-label="Back" style="width: 40px; height: 40px; transform: rotate(180deg)">{ic("right", 24)}</button>'


def msearch(t, ph='Search', lid='msq'):
    return (f'<div style="padding: 0 16px 10px; background: {t["surface"]}"><label class="sr" for="{lid}-{t["name"]}">{ph}</label><div style="position: relative; display: flex; align-items: center"><span style="position: absolute; left: 12px; display: flex; color: {t["muted"]}">{ic("search", 18)}</span>'
            f'<input id="{lid}-{t["name"]}" class="field" placeholder="{ph}" style="width: 100%; height: 42px; padding: 0 12px 0 40px; font-size: 15px; background: {t["well"]}; border-radius: 12px"></div></div>')


def chips(t, items, active):
    return (f'<div role="group" aria-label="Filters" style="display: flex; gap: 8px; padding: 0 16px 12px; background: {t["surface"]}; border-bottom: 1px solid {t["border"]}">'
            + ''.join(f'<button class="chip{" chip-on" if x == active else ""}" style="height: 34px; padding: 0 14px; font-size: 14px">{x}</button>' for x in items) + '</div>')


def mrow_dm(t, key, prev, time, pres, unread=None):
    b = count(t, unread) if unread else ''
    return (f'<a href="#" class="row" style="gap: 12px; padding: 10px 16px; border-radius: 0; text-decoration: none; color: {t["text"]}">{avatar(t, key, 46, pres, ring=t["surface"])}'
            f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px"><span style="display: flex; gap: 8px"><span style="flex: 1; font-size: 16px; font-weight: {700 if unread else 600}">{PEOPLE[key][0]}</span><span class="tnum" style="font-size: 12px; color: {t["brandText"] if unread else t["muted"]}; font-weight: {700 if unread else 500}">{time}</span></span>'
            f'<span style="display: flex; gap: 8px; align-items: center"><span style="flex: 1; font-size: 14px; color: {t["text"] if unread else t["text2"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{prev}</span>{b}</span></span></a>')


def mrow_ch(t, name, prev, time, unread=None, mention=False):
    b = count(t, unread, 'solid' if mention else 'neutral') if unread else ''
    return (f'<a href="#" class="row" style="gap: 12px; padding: 10px 16px; border-radius: 0; text-decoration: none; color: {t["text"]}">'
            f'<span style="width: 46px; height: 46px; flex: 0 0 46px; border-radius: 14px; background: {t["tint"]}; display: flex; align-items: center; justify-content: center">{ic("hash", 22, t["brandText"], 2)}</span>'
            f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px"><span style="display: flex; gap: 8px"><span style="flex: 1; font-size: 16px; font-weight: {700 if unread else 600}">{name}</span><span class="tnum" style="font-size: 12px; color: {t["muted"]}">{time}</span></span>'
            f'<span style="display: flex; gap: 8px; align-items: center"><span style="flex: 1; font-size: 14px; color: {t["text"] if unread else t["text2"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{prev}</span>{b}</span></span></a>')


def secl(t, s):
    return f'<div style="padding: 14px 16px 4px; font-size: 12px; font-weight: 700; letter-spacing: .05em; text-transform: uppercase; color: {t["text2"]}">{s}</div>'


def chats(t, android=False):
    lst = (secl(t, 'Channels') + mrow_ch(t, 'product-launch', 'Ananya: Morning! The comparison now fits…', '10:18', '3', True)
           + mrow_ch(t, 'design-review', 'Priya: Softer cards it is', '9:40', '2') + mrow_ch(t, 'general', 'Neha: Diwali offsite photos are up', 'Sun')
           + secl(t, 'Direct messages') + mrow_dm(t, 'ananya', 'typing…', 'now', 'online', '1') + mrow_dm(t, 'ravi', 'On it — will share the draft by EOD', '10:31', 'online', '2')
           + mrow_dm(t, 'meera', 'Can we sync on Q1 hiring plan?', '9:52', 'busy') + mrow_dm(t, 'karan', 'You: Thanks, merged!', 'Yest.', 'away'))
    if android:
        top = (f'<header style="display: flex; align-items: center; gap: 8px; height: 64px; padding: 0 8px 0 16px; background: {t["surface"]}">{orgbtn(t)}'
               f'<h1 style="margin: 0 0 0 8px; flex: 1; font-size: 22px; font-weight: 600">Chats</h1>{mib(t, "search", "Search", 48)}{mib(t, "more", "More", 48)}</header>')
        fab = (f'<button class="btn-p" aria-label="New message" style="position: absolute; right: 16px; bottom: 100px; height: 56px; padding: 0 20px; border-radius: 16px; font-size: 15px; box-shadow: 0 6px 16px rgba(91,79,233,.35)">{ic("compose", 22, "#FFFFFF", 2)}New chat</button>')
        inner = top + chips(t, ['All', 'Unread', 'Mentions'], 'All') + f'<div class="scroll" style="flex: 1; overflow-y: auto; background: {t["surface"]}">{lst}</div>' + fab
        return mphone(t, inner, 'Connect mobile · Chats (Android)', 'Chats')
    top = topbar(t, 'Chats', orgbtn(t), mib(t, 'settings', 'Filters'))
    fab = (f'<button class="btn-p" aria-label="New message" style="position: absolute; right: 18px; bottom: 102px; width: 56px; height: 56px; border-radius: 50%; box-shadow: 0 8px 20px rgba(91,79,233,.35)">{ic("compose", 24, "#FFFFFF", 2)}</button>')
    inner = top + msearch(t) + chips(t, ['All', 'Unread', 'Mentions'], 'All') + f'<div class="scroll" style="flex: 1; overflow-y: auto; background: {t["surface"]}">{lst}</div>' + fab
    return mphone(t, inner, 'Connect mobile · Chats' + (' (dark)' if t['name'] == 'dark' else ''), 'Chats')


def conv_header(t, title, subt):
    return (f'<header style="display: flex; align-items: center; gap: 6px; padding: 4px 8px 10px; background: {t["surface"]}; border-bottom: 1px solid {t["border"]}">{back(t)}'
            f'<button aria-label="Channel details" style="flex: 1; min-width: 0; display: flex; flex-direction: column; text-align: left"><span style="font-size: 17px; font-weight: 700; display: flex; align-items: center; gap: 4px">{title}</span>'
            f'<span style="font-size: 12px; color: {t["text2"]}">{subt}</span></button>{mib(t, "search", "Search")}{mib(t, "tasks", "Tasks")}</header>')


def mcomposer(t):
    return (f'<div style="display: flex; align-items: flex-end; gap: 8px; padding: 8px 10px 30px; background: {t["surface"]}; border-top: 1px solid {t["border"]}">'
            f'<button class="ib" aria-label="Add attachment" style="width: 40px; height: 40px; border-radius: 50%; background: {t["hover"]}">{ic("plus", 22)}</button>'
            f'<div style="flex: 1; display: flex; align-items: center; min-height: 40px; padding: 0 6px 0 14px; border-radius: 20px; background: {t["well"]}; border: 1px solid {t["border2"]}">'
            f'<label class="sr" for="mc-{t["name"]}">Message</label><input id="mc-{t["name"]}" placeholder="Message #product-launch" style="flex: 1; border: 0; outline: none; background: transparent; font-size: 15px; height: 38px; min-width: 0">'
            f'<button class="ib" aria-label="Emoji" style="width: 32px; height: 32px">{ic("smile", 20)}</button></div>'
            f'<button class="btn-p" aria-label="Send" style="width: 40px; height: 40px; border-radius: 50%">{ic("send", 18, "#FFFFFF", 2)}</button></div>')


def msgs(t):
    return (f'<div class="scroll" style="flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column-reverse; background: {t["well"]}"><div style="padding: 8px 14px">'
            + date_divider(t, 'Yesterday')
            + incoming(t, 'ravi', '7:05 PM', [bubble_in(t, f'Can we move the GST note above the CTA, {mention(t, "Amit")}?')], 'online', after=reactions(t, [('👍', 4, True), ('🎉', 2, False)], False) + thread_summary(t, ['ananya', 'karan'], 4, '2h ago'))
            + incoming(t, 'priya', '7:12 PM', [task_card(t, 'CX-142', 'Finalise pricing page copy', 'ravi', 'Due Fri', 'soon', 'High', 'progress', ['Open'], w=300)])
            + new_divider(t)
            + incoming(t, 'ananya', '10:18 AM', [bubble_in(t, 'The comparison table now fits on mobile without sideways scrolling.'), file_attach(t, 'pricing-table.pdf', 'PDF · 840 KB').replace('width: 340px', 'width: 270px')], 'online')
            + outgoing(t, '10:24 AM', ['Agreed — moving the GST note above the CTA.'], status='read')
            + f'<div style="padding: 4px 2px">{typing(t, "<strong style=" + chr(34) + "font-weight: 600" + chr(34) + ">Ananya</strong> is typing…")}</div></div></div>')


def conversation(t):
    inner = conv_header(t, '# product-launch', '12 members · Launch on Mon, 30 Nov') + msgs(t) + mcomposer(t)
    return mphone(t, inner, 'Connect mobile · Conversation' + (' (dark)' if t['name'] == 'dark' else ''))


def sheet(t, inner, h_=None):
    return (f'<div style="position: absolute; inset: 0; background: rgba(20,24,36,.45); display: flex; flex-direction: column; justify-content: flex-end">'
            f'<div role="dialog" aria-modal="true" style="background: {t["surface"]}; border-radius: 22px 22px 0 0; padding: 8px 0 34px; {("height: " + str(h_) + "px") if h_ else ""}">'
            f'<div aria-hidden="true" style="width: 40px; height: 5px; border-radius: 3px; background: {t["border2"]}; margin: 0 auto 12px"></div>{inner}</div></div>')


def longpress(t):
    t = LIGHT
    emojis = ''.join(f'<button aria-label="React {e}" style="width: 44px; height: 44px; border-radius: 50%; background: {t["hover"]}; font-size: 22px">{e}</button>' for e in ['👍', '❤️', '😂', '🎉', '👀', '🙏'])
    act = lambda i, l, danger=False: (f'<button class="row" style="gap: 14px; height: 52px; padding: 0 20px; border-radius: 0; font-size: 16px; font-weight: 500; color: {t["danger"] if danger else t["text"]}">{ic(i, 21, t["danger"] if danger else t["text2"])}{l}</button>')
    preview = (f'<div style="padding: 0 16px 12px"><div style="padding: 10px 12px; border-radius: 14px; background: {t["well"]}; border: 1px solid {t["border"]}">'
               f'<div style="font-size: 13px; font-weight: 700">Ravi Kumar <span style="font-weight: 400; color: {t["muted"]}">· 7:05 PM</span></div><div style="font-size: 14px; color: {t["text2"]}; margin-top: 2px">Can we move the GST note above the CTA, @Amit?</div></div></div>')
    inner = (f'<div style="display: flex; justify-content: space-between; padding: 0 16px 14px">{emojis}<button aria-label="More reactions" style="width: 44px; height: 44px; border-radius: 50%; background: {t["hover"]}; display: flex; align-items: center; justify-content: center">{ic("plus", 20)}</button></div>'
             + preview + f'<div style="border-top: 1px solid {t["border"]}">' + act('reply', 'Reply in thread') + act('newtask', 'Create task') + act('file', 'Copy text') + act('pin', 'Pin to channel')
             + act('bell', 'Remind me') + act('edit', 'Edit') + act('x', 'Delete', True) + '</div>')
    base = conv_header(t, '# product-launch', '12 members') + msgs(t) + mcomposer(t)
    return mphone(t, base + sheet(t, inner), 'Connect mobile · Message long-press menu')


def attach():
    t = LIGHT
    opt = lambda i, l, c: (f'<button style="display: flex; flex-direction: column; align-items: center; gap: 8px; font-size: 13px; font-weight: 600">'
                           f'<span style="width: 60px; height: 60px; border-radius: 18px; background: {c}; display: flex; align-items: center; justify-content: center">{ic(i, 26, "#FFFFFF", 2)}</span>{l}</button>')
    recent = ''.join(f'<span aria-hidden="true" style="flex: 0 0 82px; height: 82px; border-radius: 12px; background: {c}"></span>' for c in ['#DCDCFE', '#FFE6D1', '#CCF5EE', '#FCE4F1'])
    inner = (f'<div style="padding: 0 20px"><div style="display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px">'
             + opt('image', 'Camera', '#0F766E') + opt('image', 'Photos', '#5B4FE9') + opt('file', 'Files', '#1D4ED8') + opt('newtask', 'Task', '#C2410C') + opt('list', 'Poll', '#BE185D')
             + f'</div><div style="font-size: 12px; font-weight: 700; color: {t["text2"]}; letter-spacing: .04em; text-transform: uppercase; margin: 22px 0 10px">Recent photos</div>'
             f'<div style="display: flex; gap: 8px; overflow: hidden">{recent}</div></div>')
    base = conv_header(t, '# product-launch', '12 members') + msgs(t) + mcomposer(t)
    return mphone(t, base + sheet(t, inner), 'Connect mobile · Attachment sheet')


def mthread():
    t = LIGHT
    hdr = (f'<header style="display: flex; align-items: center; gap: 6px; padding: 4px 8px 10px; background: {t["surface"]}; border-bottom: 1px solid {t["border"]}">{back(t)}'
           f'<div style="flex: 1"><div style="font-size: 17px; font-weight: 700">Thread</div><div style="font-size: 12px; color: {t["text2"]}">#product-launch</div></div>'
           f'<button class="chip chip-on" aria-pressed="true" style="height: 34px; padding: 0 12px; font-size: 13px">{ic("bell", 15, "currentColor", 2)}Following</button></header>')
    body = (f'<div class="scroll" style="flex: 1; overflow-y: auto; background: {t["well"]}"><div style="padding: 12px 14px; background: {t["surface"]}; border-bottom: 1px solid {t["border"]}">'
            + incoming(t, 'priya', 'Yesterday 6:45 PM', [bubble_in(t, 'Latest draft is attached — feedback by tomorrow EOD please.'), image_attach(t, 'pricing-page-v3.png', '1.2 MB', 250, 140)], after=reactions(t, [('👍', 4, True)], False))
            + f'</div><div style="padding: 10px 16px 0; font-size: 13px; font-weight: 700; color: {t["text2"]}">4 replies</div><div style="padding: 4px 14px">'
            + incoming(t, 'ravi', '7:05 PM', [bubble_in(t, 'GST note is easy to miss on mobile.')], 'online') + incoming(t, 'ananya', '7:20 PM', [bubble_in(t, 'I can bump it to 13px so it passes contrast.')])
            + incoming(t, 'karan', '8:02 PM', [bubble_in(t, 'Razorpay test checkout shows the tax line now.')]) + '</div></div>')
    comp = mcomposer(t).replace('Message #product-launch', 'Reply…')
    comp = comp.replace('<div style="display: flex; align-items: flex-end; gap: 8px; padding: 8px 10px 30px', f'<div style="padding: 8px 16px 0; background: {t["surface"]}; border-top: 1px solid {t["border"]}">{checkbox(t, False, "<span style=" + chr(34) + "font-size: 13px; color: " + t["text2"] + chr(34) + ">Also send to #product-launch</span>", 16)}</div><div style="display: flex; align-items: flex-end; gap: 8px; padding: 8px 10px 30px', 1)
    comp = comp.replace(f'border-top: 1px solid {t["border"]}"><button class="ib" aria-label="Add', '"><button class="ib" aria-label="Add', 1)
    return mphone(t, hdr + body + comp, 'Connect mobile · Thread')


def mhome(t):
    def need(av, title, snip, a1):
        return (f'<div style="display: flex; gap: 12px; padding: 12px 0; border-bottom: 1px solid {t["border"]}">{av}<div style="flex: 1; min-width: 0">'
                f'<div style="font-size: 14px; line-height: 19px">{title}</div><div style="font-size: 13px; color: {t["text2"]}; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{snip}</div>'
                f'<div style="display: flex; gap: 8px; margin-top: 8px">{btn(t, a1, "p", hgt=32, fs=13)}{btn(t, "Snooze", "s", hgt=32, fs=13)}</div></div></div>')
    needs = (need(avatar(t, 'ravi', 36), '<strong>Ravi</strong> mentioned you in <strong>#product-launch</strong>', '“Can we move the GST note above the CTA?”', 'Reply')
             + need(avatar(t, 'neha', 36), '<strong>Neha</strong> requested approval', 'AWS invoice for November · ₹18,400', 'Approve')
             + need(avatar(t, 'priya', 36), '<strong>Priya</strong> assigned you <strong>CX-160</strong>', 'Review launch checklist · today 6 PM', 'Mark done'))
    due = ''.join(f'<div style="display: flex; align-items: center; gap: 12px; padding: 11px 0; border-bottom: 1px solid {t["border"]}">{circlecheck(t)}<span style="flex: 1; min-width: 0; font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{x}</span>{pill(t, d, k)}</div>'
                  for x, d, k in [('Fix mobile nav overflow', 'Overdue', 'danger'), ('Sign off GST invoice', '4:30 PM', 'warning'), ('Review launch checklist', '6:00 PM', 'warning')])
    cardm = lambda title, n, inner: (f'<section style="margin: 0 16px 14px; padding: 16px 16px 6px; border-radius: 18px; background: {t["surface"]}; border: 1px solid {t["border"]}">'
                                     f'<div style="display: flex; align-items: center; gap: 8px">{h(t, title, 17)}{count(t, n)}<span style="flex: 1"></span><a href="#" style="font-size: 13px; font-weight: 700">See all</a></div>{inner}</section>')
    inner = (topbar(t, 'Good morning, Amit', orgbtn(t), mib(t, 'search', 'Search'), 'Mon, 23 Nov · 4 need you')
             + f'<div class="scroll" style="flex: 1; overflow-y: auto; padding-top: 14px">{cardm("Needs you", "4", needs)}{cardm("Due today", "3", due)}'
             f'<section style="margin: 0 16px 14px; padding: 14px 16px; border-radius: 18px; background: {t["tint"]}"><div style="display: flex; align-items: center; gap: 8px">{pill(t, ic("star", 11, "currentColor", 2) + "AI summary", "brand", 11)}<strong style="font-size: 14px">#design-review</strong></div>'
             f'<p style="margin: 8px 0 0; font-size: 14px; line-height: 20px">Team picked the softer card style. Ananya needs your call on the dark-mode banner by Wednesday.</p></section></div>')
    return mphone(t, inner, 'Connect mobile · Home' + (' (dark)' if t['name'] == 'dark' else ''), 'Home')


def mtasks():
    t = LIGHT
    segc = f'<div style="padding: 0 16px 12px; background: {t["surface"]}; border-bottom: 1px solid {t["border"]}">{seg(t, ["Today", "Upcoming", "Overdue · 2"], "Today", 40).replace("display: inline-flex; gap: 2px", "display: flex; gap: 2px").replace("height: 34px; padding: 0 12px", "flex: 1; justify-content: center; height: 34px; padding: 0 12px")}</div>'

    def row(num, title, proj, due, dk, pr, swipe=None):
        inner = (f'<div style="display: flex; align-items: center; gap: 12px; padding: 12px 16px; background: {t["surface"]}; position: relative; {("transform: translateX(" + ("96px" if swipe == "right" else "-96px") + ")") if swipe else ""}">'
                 f'{circlecheck(t)}<div style="flex: 1; min-width: 0"><div style="font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{title}</div>'
                 f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 4px"><span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {t["muted"]}">{num}</span>{proj_chip(t, proj)}</div></div>'
                 f'<div style="display: flex; flex-direction: column; align-items: flex-end; gap: 6px">{pill(t, due, dk)}{prio(t, pr, False)}</div></div>')
        bgr = ''
        if swipe == 'right':
            bgr = f'<div aria-hidden="true" style="position: absolute; inset: 0; background: {t["online"]}; display: flex; align-items: center; padding-left: 22px; gap: 8px; color: #FFFFFF; font-weight: 700; font-size: 14px">{ic("check", 22, "#FFFFFF", 2.6)}Done</div>'
        if swipe == 'left':
            bgr = f'<div aria-hidden="true" style="position: absolute; inset: 0; background: {t["away"]}; display: flex; align-items: center; justify-content: flex-end; padding-right: 18px; gap: 8px; color: #141824; font-weight: 700; font-size: 14px">Snooze{ic("clock", 20, "#141824", 2.2)}</div>'
        return f'<div style="position: relative; overflow: hidden; border-bottom: 1px solid {t["border"]}">{bgr}{inner}</div>'
    lst = (secl(t, 'Overdue') + row('CX-138', 'Fix mobile nav overflow', 'Website Revamp', '2d late', 'danger', 'Urgent', 'right')
           + row('CX-127', 'Collect GST numbers', 'Billing', '1d late', 'danger', 'Medium')
           + secl(t, 'Today') + row('CX-160', 'Review launch checklist', 'Product Launch', '6 PM', 'warning', 'High', 'left')
           + row('CX-149', 'Sign off GST invoice template', 'Billing', '4:30 PM', 'warning', 'Medium') + row('CX-152', 'Reply to Acme renewal', 'Sales Ops', '7 PM', 'warning', 'Medium'))
    fab = f'<button class="btn-p" aria-label="Add task" style="position: absolute; right: 18px; bottom: 102px; width: 56px; height: 56px; border-radius: 50%; box-shadow: 0 8px 20px rgba(91,79,233,.35)">{ic("plus", 26, "#FFFFFF", 2.2)}</button>'
    hint = f'<div style="padding: 10px 16px; font-size: 12px; color: {t["muted"]}; text-align: center">Swipe right to complete · left to snooze</div>'
    return mphone(t, topbar(t, 'My Tasks', orgbtn(t), mib(t, 'settings', 'Filter')) + segc + f'<div class="scroll" style="flex: 1; overflow-y: auto; background: {t["surface"]}">{lst}{hint}</div>' + fab, 'Connect mobile · My Tasks', 'Tasks')


def mtask_detail():
    t = LIGHT
    f = lambda k, v: f'<div style="display: flex; align-items: center; padding: 11px 0; border-bottom: 1px solid {t["border"]}; font-size: 14px"><span style="width: 104px; color: {t["text2"]}">{k}</span><span style="flex: 1; display: flex; gap: 6px; align-items: center; flex-wrap: wrap">{v}</span></div>'
    hdr = (f'<header style="display: flex; align-items: center; gap: 6px; padding: 4px 8px 8px; background: {t["surface"]}">{back(t)}<span class="tnum" style="flex: 1; font-family: {MONO}; font-size: 13px; color: {t["text2"]}">CX-142</span>{mib(t, "link", "Copy link")}{mib(t, "more", "More")}</header>')
    chk = ''.join(f'<div style="display: flex; align-items: center; gap: 12px; padding: 8px 0">{checkbox(t, d)}<span style="font-size: 15px; {"text-decoration: line-through; color: " + t["text2"] if d else ""}">{x}</span></div>'
                  for x, d in [('Headlines for each tier', True), ('GST note above CTA', True), ('FAQ: invoices', True), ('Legal review', False), ('Hindi handoff', False)])
    body = (f'<div class="scroll" style="flex: 1; overflow-y: auto; padding: 4px 18px 20px; background: {t["surface"]}">'
            f'<h1 style="margin: 0; font-size: 22px; line-height: 28px; font-weight: 800">Finalise pricing page copy</h1>'
            f'<div style="display: flex; gap: 8px; margin: 12px 0 6px">{status_pill(t, "In progress")}{proj_chip(t, "Website Revamp")}</div>'
            + f('Assignee', person(t, 'ravi', 24)) + f('Reviewer', person(t, 'priya', 24)) + f('Due', due_chip(t, 'Fri, 27 Nov · 6 PM', 'warning')) + f('Priority', prio(t, 'High')) + f('Labels', label_chip(t, 'copy') + label_chip(t, 'gtm'))
            + f'<div style="display: flex; align-items: center; margin: 18px 0 4px"><strong style="flex: 1; font-size: 15px">Checklist</strong><span class="tnum" style="font-size: 13px; color: {t["text2"]}">3/5</span></div>{chk}'
            + f'<strong style="display: block; font-size: 15px; margin: 18px 0 6px">Comments · 2</strong>'
            + incoming(t, 'ravi', '10:31 AM', [bubble_in(t, 'Waiting on legal for “cancel anytime”.')]) + incoming(t, 'priya', '10:40 AM', [bubble_in(t, 'I’ll nudge them.')]) + '</div>')
    foot = (f'<div style="display: flex; gap: 10px; padding: 10px 16px 30px; background: {t["surface"]}; border-top: 1px solid {t["border"]}">{btn(t, "Comment", "s", "chat", hgt=48, fs=15, extra="flex: 1")}{btn(t, "Mark done", "p", "check", hgt=48, fs=15, extra="flex: 1.4")}</div>')
    return mphone(t, hdr + body + foot, 'Connect mobile · Task detail')


def quickadd():
    t = LIGHT
    tok = lambda s, k: f'<span style="padding: 1px 6px; border-radius: 6px; background: {t["tint"] if k == "b" else t["warnTint"]}; color: {t["brandText"] if k == "b" else t["warning"]}; font-weight: 700">{s}</span>'
    inner = (f'<div style="padding: 0 20px"><div style="font-size: 17px; font-weight: 700; margin-bottom: 12px">New task</div>'
             f'<div class="composer" style="padding: 12px 14px; border-radius: 14px; border: 1px solid {t["brand"]}; box-shadow: 0 0 0 3px {t["tint"]}; font-size: 16px; line-height: 24px">'
             f'Send GST invoice to Acme {tok("@Neha", "b")} {tok("#Billing", "b")} {tok("Fri 5pm", "w")}<span aria-hidden="true" style="display: inline-block; width: 2px; height: 20px; background: {t["brand"]}; vertical-align: middle; margin-left: 2px"></span></div>'
             f'<div style="display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px">{person(t, "neha", 22)}{proj_chip(t, "Billing")}{due_chip(t, "Fri, 27 Nov · 5:00 PM", "warning")}</div>'
             f'<p style="margin: 12px 0 0; font-size: 13px; color: {t["muted"]}">Tip: type <strong>@</strong> to assign, <strong>#</strong> for project, <strong>!high</strong> for priority, or a date like “tomorrow 10am”.</p>'
             f'<div style="display: flex; gap: 8px; margin-top: 16px">' + ''.join(f'<button class="ib" aria-label="{l}" style="width: 42px; height: 42px; border-radius: 12px; background: {t["hover"]}">{ic(i, 20)}</button>' for i, l in [('calendar', 'Due date'), ('flag', 'Priority'), ('users', 'Assignee'), ('list', 'Checklist')])
             + f'<span style="flex: 1"></span>{btn(t, "Add task", "p", hgt=42, fs=15)}</div></div>')
    return mphone(t, topbar(t, 'My Tasks', orgbtn(t)) + f'<div style="flex: 1; background: {t["surface"]}"></div>' + sheet(t, inner), 'Connect mobile · Quick add', 'Tasks')


def mactivity():
    t = LIGHT
    def it(av, html, snip, time, unread=False):
        return (f'<a href="#" class="row" style="align-items: flex-start; gap: 12px; padding: 12px 16px; border-radius: 0; text-decoration: none; color: {t["text"]}; {"background: " + t["tint"] if unread else ""}">{av}'
                f'<span style="flex: 1; min-width: 0"><span style="display: block; font-size: 14px; line-height: 19px">{html}</span><span style="display: block; font-size: 13px; color: {t["text2"]}; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{snip}</span></span>'
                f'<span style="display: flex; flex-direction: column; align-items: flex-end; gap: 6px"><span class="tnum" style="font-size: 12px; color: {t["muted"]}">{time}</span>{("<span aria-label=" + chr(34) + "Unread" + chr(34) + " style=" + chr(34) + "width: 8px; height: 8px; border-radius: 50%; background: " + t["brand"] + chr(34) + "></span>") if unread else ""}</span></a>')
    lst = (secl(t, 'Today') + it(avatar(t, 'ravi', 40), '<strong>Ravi Kumar</strong> mentioned you in #product-launch', '“Can we move the GST note above the CTA?”', '7:05 PM', True)
           + it(avatar(t, 'priya', 40), '<strong>Priya</strong> assigned you <strong>CX-160</strong>', 'Review launch checklist · today 6 PM', '8:40 AM', True)
           + it(avatar(t, 'karan', 40), '<strong>Karan</strong> replied in a thread', '“Razorpay test checkout shows the tax line…”', '8:02 AM', True)
           + secl(t, 'Yesterday') + it(avatar(t, 'ananya', 40), '<strong>Ananya</strong> and 3 others reacted 👍', '“I’ll review the final version Friday…”', '11:30 PM')
           + it(avatar(t, 'ravi', 40), '<strong>Ravi</strong> completed <strong>CX-131</strong>', 'Set up Razorpay test keys', '6:15 PM')
           + it(avatar(t, 'meera', 40), '<strong>Meera</strong> changed a due date', 'CX-149 · Thu → Today', '4:02 PM'))
    return mphone(t, topbar(t, 'Activity', orgbtn(t), f'<button class="btn-g" style="height: 36px; padding: 0 10px; font-size: 14px">Mark all read</button>') + chips(t, ['All', 'Mentions', 'Tasks', 'Reactions'], 'All')
                  + f'<div class="scroll" style="flex: 1; overflow-y: auto; background: {t["surface"]}">{lst}</div>', 'Connect mobile · Activity', 'Activity')


def mrow(t, icon, label, right='', danger=False):
    return (f'<button class="row" style="gap: 14px; height: 54px; padding: 0 16px; border-radius: 0; border-bottom: 1px solid {t["border"]}; font-size: 16px; color: {t["danger"] if danger else t["text"]}">'
            f'{ic(icon, 21, t["danger"] if danger else t["text2"])}<span style="flex: 1">{label}</span>{right}{"" if danger else ic("right", 17, t["muted"])}</button>')


def you():
    t = LIGHT
    grp = lambda inner: f'<div style="margin: 0 16px 16px; border-radius: 16px; overflow: hidden; background: {t["surface"]}; border: 1px solid {t["border"]}">{inner}</div>'
    prof = (f'<div style="display: flex; align-items: center; gap: 14px; margin: 16px; padding: 16px; border-radius: 18px; background: {t["surface"]}; border: 1px solid {t["border"]}">{avatar(t, "amit", 60, "online")}'
            f'<div style="flex: 1"><div style="font-size: 19px; font-weight: 800">Amit Srivastav</div><div style="font-size: 13px; color: {t["text2"]}">Business Head · JD Fusion</div>'
            f'<button style="margin-top: 8px; display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 12px; border-radius: 999px; background: {t["successTint"]}; color: {t["success"]}; font-size: 13px; font-weight: 700"><span style="width: 8px; height: 8px; border-radius: 50%; background: {t["online"]}"></span>Available{ic("down", 14, "currentColor", 2)}</button></div></div>')
    body = (prof + grp(mrow(t, 'smile', 'Set a custom status') + mrow(t, 'pause', 'Pause notifications', f'<span style="font-size: 14px; color: {t["muted"]}">Off</span>'))
            + grp(mrow(t, 'bell', 'Notifications') + mrow(t, 'circlecheck', 'Notification health', pill(t, '1 issue', 'warning')) + mrow(t, 'smile', 'Appearance', f'<span style="font-size: 14px; color: {t["muted"]}">System</span>'))
            + grp(mrow(t, 'building', 'Switch organisation', f'<span style="font-size: 14px; color: {t["muted"]}">3 orgs</span>') + mrow(t, 'settings', 'Settings') + mrow(t, 'help', 'Help & feedback'))
            + grp(mrow(t, 'x', 'Sign out', danger=True)))
    return mphone(t, topbar(t, 'You') + f'<div class="scroll" style="flex: 1; overflow-y: auto">{body}</div>', 'Connect mobile · You', 'You')


def status_sheet():
    t = LIGHT
    opt = lambda c, l, sub_, on=False: (f'<button class="row" style="gap: 14px; height: 56px; padding: 0 20px; border-radius: 0; font-size: 16px"><span style="width: 12px; height: 12px; border-radius: 50%; background: {c}"></span>'
                                        f'<span style="flex: 1; display: flex; flex-direction: column"><span style="font-weight: 600">{l}</span>{("<span style=" + chr(34) + "font-size: 12px; color: " + t["text2"] + chr(34) + ">" + sub_ + "</span>") if sub_ else ""}</span>{ic("check", 20, t["brandText"], 2.4) if on else ""}</button>')
    clear = ''.join(f'<button class="chip{" chip-on" if on else ""}" style="height: 34px; padding: 0 12px; font-size: 13px">{x}</button>' for x, on in [('30 min', False), ('1 hour', False), ('Today', True), ('This week', False), ('Never', False)])
    inner = (f'<div style="padding: 0 20px 12px"><div style="font-size: 17px; font-weight: 700; margin-bottom: 12px">Set your status</div>'
             f'<div style="display: flex; align-items: center; gap: 10px; height: 48px; padding: 0 12px; border-radius: 12px; border: 1px solid {t["border2"]}"><span style="font-size: 20px">🏝️</span>'
             f'<label class="sr" for="cst">Custom status</label><input id="cst" value="On leave till Thursday" style="flex: 1; border: 0; outline: none; background: transparent; font-size: 15px"><button aria-label="Clear" style="display: flex; color: {t["muted"]}">{ic("x", 18)}</button></div>'
             f'<div style="font-size: 12px; font-weight: 700; color: {t["text2"]}; letter-spacing: .04em; text-transform: uppercase; margin: 14px 0 8px">Clear after</div><div style="display: flex; gap: 6px; flex-wrap: wrap">{clear}</div></div>'
             f'<div style="border-top: 1px solid {t["border"]}">' + opt(t['online'], 'Available', '') + opt(t['busy'], 'Busy', 'Notifications still arrive') + opt(t['away'], 'Away', '', True)
             + opt(t['busy'], 'Do not disturb', 'Pause all except urgent') + opt(t['offline'], 'Invisible', 'Appear offline') + '</div>'
             f'<div style="padding: 12px 20px 0">{btn(t, "Save status", "p", hgt=48, fs=15, extra="width: 100%")}</div>')
    return mphone(t, topbar(t, 'You') + f'<div style="flex: 1"></div>' + sheet(t, inner), 'Connect mobile · Status picker', 'You')


def lock():
    t = DARK
    def notif(title, body, time, actions=''):
        return (f'<div style="margin: 0 10px 8px; padding: 12px 14px; border-radius: 20px; background: rgba(40,44,58,.72); backdrop-filter: blur(20px); color: #FFFFFF">'
                f'<div style="display: flex; align-items: center; gap: 8px; font-size: 12px; color: rgba(255,255,255,.75)">{logo(18, False)}<span style="flex: 1; font-weight: 600; letter-spacing: .02em">CONNECT</span><span class="tnum">{time}</span></div>'
                f'<div style="font-size: 15px; font-weight: 700; margin-top: 6px">{title}</div><div style="font-size: 14px; line-height: 19px; color: rgba(255,255,255,.88); margin-top: 1px">{body}</div>{actions}</div>')
    acts = lambda *a: '<div style="display: flex; gap: 8px; margin-top: 10px">' + ''.join(f'<button style="flex: 1; height: 36px; border-radius: 12px; background: rgba(255,255,255,.16); color: #FFFFFF; font-size: 14px; font-weight: 600">{x}</button>' for x in a) + '</div>'
    inner = (f'<div style="text-align: center; color: #FFFFFF; padding: 30px 0 34px"><div style="font-size: 17px; font-weight: 600; opacity: .85">Monday, 23 November</div>'
             f'<div class="tnum" style="font-size: 84px; line-height: 92px; font-weight: 700; letter-spacing: -.02em">9:41</div></div>'
             + notif('Ravi Kumar · #product-launch', 'Can we move the GST note above the CTA?', 'now', acts('Reply', 'Mark read'))
             + notif('Priya Sharma mentioned you', '@Amit launch checklist is ready for your review', '2m ago')
             + notif('New task assigned · CX-160', 'Review launch checklist · due today 6:00 PM · from Priya', '8m ago', acts('Accept', 'Open'))
             + notif('Overdue: CX-138', 'Fix mobile nav overflow was due 2 days ago', '1h ago'))
    body = (f'<div style="width: {W}px; height: {HH}px; display: flex; flex-direction: column; padding-top: 44px; background: linear-gradient(160deg,#2C2870 0%,#3D2756 50%,#4C2F25 100%); font-family: {FONT}; overflow: hidden">{inner}</div>')
    return page('Connect mobile · Lock screen notifications', body, state_css(t), '{"$preview":{"width":%d,"height":%d}}' % (W, HH))


SCREENS = [('MChats', lambda: chats(LIGHT), 'Mobile · Chats'), ('MConversation', lambda: conversation(LIGHT), 'Mobile · Conversation'),
           ('MLongPress', lambda: longpress(LIGHT), 'Mobile · Long-press menu'), ('MAttach', attach, 'Mobile · Attachment sheet'),
           ('MThread', mthread, 'Mobile · Thread'), ('MHome', lambda: mhome(LIGHT), 'Mobile · Home'),
           ('MTasks', mtasks, 'Mobile · My Tasks (swipe)'), ('MTaskDetail', mtask_detail, 'Mobile · Task detail'),
           ('MQuickAdd', quickadd, 'Mobile · Quick add'), ('MActivity', mactivity, 'Mobile · Activity'),
           ('MYou', you, 'Mobile · You'), ('MStatus', status_sheet, 'Mobile · Status picker'),
           ('MLock', lock, 'Mobile · Lock-screen pushes'), ('MAndroidChats', lambda: chats(LIGHT, True), 'Mobile · Android Chats'),
           ('MChatsDark', lambda: chats(DARK), 'Mobile · Chats · Dark'), ('MConversationDark', lambda: conversation(DARK), 'Mobile · Conversation · Dark'),
           ('MHomeDark', lambda: mhome(DARK), 'Mobile · Home · Dark')]

if __name__ == '__main__':
    import sys
    for n, f, _ in SCREENS:
        open(f'{sys.argv[1]}/{n}.dc.html', 'w').write(f())

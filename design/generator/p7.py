from kit import *
from main import messages as ch_msgs

T = LIGHT
WALL = 'linear-gradient(135deg,#C9D3F5 0%,#E6D9F2 45%,#F7DCCB 100%)'


def inject(base, extra):
    idx = base.rfind('</div>\n</x-dc>')
    return base[:idx] + extra + base[idx:]


def tl():
    return ('<div aria-hidden="true" style="position: absolute; top: 16px; left: 18px; display: flex; gap: 8px; z-index: 4">'
            + ''.join(f'<span style="width: 12px; height: 12px; border-radius: 50%; background: {c}; box-shadow: inset 0 0 0 .5px rgba(0,0,0,.2)"></span>' for c in ['#FF5F57', '#FEBC2E', '#28C840']) + '</div>')


def mac():
    t = T
    body = app_body(t).replace('padding: 14px 0 16px; background', 'padding: 44px 0 16px; background', 1)
    drag = (f'<div title="Drag to move window" style="position: absolute; top: 0; left: 64px; right: 0; height: 12px"></div>'
            f'<div style="position: absolute; top: 0; left: 0; width: 64px; height: 40px" title="Drag to move window"></div>')
    base = page('Connect desktop · macOS window', body, state_css(t), P1440)
    return inject(base, tl() + drag)


def win():
    t = T
    body = app_body(t).replace('height: 900px; display: flex', 'height: 864px; display: flex', 1)
    ctl = lambda icon_svg, label, hover='': f'<button aria-label="{label}" style="width: 46px; height: 36px; display: flex; align-items: center; justify-content: center; color: {t["text"]}; {hover}">{icon_svg}</button>'
    mn = '<svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><path d="M0 5h10" stroke="currentColor" stroke-width="1"></path></svg>'
    mx = '<svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><rect x=".5" y=".5" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1"></rect></svg>'
    cl = '<svg aria-hidden="true" width="10" height="10" viewBox="0 0 10 10"><path d="M0 0l10 10M10 0L0 10" stroke="currentColor" stroke-width="1"></path></svg>'
    bar = (f'<div style="height: 36px; display: flex; align-items: center; background: {t["surface"]}; border-bottom: 1px solid {t["border"]}">'
           f'<div style="display: flex; align-items: center; gap: 8px; padding-left: 14px; width: 344px">{logo(16, False)}<span style="font-size: 12px; font-weight: 600">Connect</span><span style="font-size: 12px; color: {t["text2"]}">— #product-launch</span></div>'
           f'<div style="flex: 1; display: flex; justify-content: center"><button class="btn-s" style="width: 420px; height: 26px; font-size: 12px; gap: 8px; justify-content: flex-start; padding: 0 10px; color: {t["muted"]}">{ic("search", 13)}Search or jump to…<span style="flex: 1"></span>Ctrl K</button></div>'
           f'<div style="display: flex; width: 344px; justify-content: flex-end">{ctl(mn, "Minimise")}{ctl(mx, "Maximise")}{ctl(cl, "Close", "background: #C42B2B; color: #FFFFFF")}</div></div>')
    return page('Connect desktop · Windows window', f'<div style="height: 900px; display: flex; flex-direction: column; font-family: {FONT}">{bar}{body}</div>', state_css(t), P1440)


def tray():
    t = T
    item = lambda l, right='', on=False, dot=None, sep=False: (
        (f'<div style="height: 1px; background: rgba(0,0,0,.1); margin: 5px 10px"></div>' if sep else '')
        + f'<button role="menuitem" style="display: flex; align-items: center; gap: 8px; width: 100%; height: 26px; padding: 0 12px; border-radius: 6px; font-size: 13px; text-align: left; {("background: #3B82F6; color: #FFFFFF") if on else ""}">'
        f'<span style="width: 14px; display: inline-flex; justify-content: center">{("<span style=" + chr(34) + "width: 9px; height: 9px; border-radius: 50%; background: " + dot + chr(34) + "></span>") if dot else ""}</span><span style="flex: 1">{l}</span>{right}</button>')
    chk = '✓'
    menu_items = (item('Open Connect', '⌘O') + item('Available', chk, dot='#16A34A', sep=True) + item('Busy', dot='#DC2626') + item('Away', dot='#F59E0B') + item('Do not disturb', dot='#DC2626') + item('Invisible', dot='#9CA3AF')
                  + item('Pause notifications', '▸', on=True, sep=True) + item('Switch organisation', '▸') + item('Quit Connect', '⌘Q', sep=True))
    sub_ = ''.join(f'<button role="menuitem" style="display: block; width: 100%; height: 26px; padding: 0 14px; border-radius: 6px; font-size: 13px; text-align: left">{x}</button>' for x in ['For 30 minutes', 'For 1 hour', 'Until tomorrow 9 AM', 'Custom…'])
    macbar = (f'<div style="height: 28px; display: flex; align-items: center; gap: 16px; padding: 0 14px; background: rgba(255,255,255,.55); backdrop-filter: blur(20px); font-size: 13px; font-weight: 600; color: #141824">'
              f'<span>Finder</span><span style="font-weight: 400">File</span><span style="font-weight: 400">Edit</span><span style="flex: 1"></span>'
              f'<span style="position: relative; display: inline-flex; padding: 2px 6px; border-radius: 5px; background: rgba(0,0,0,.12)">{logo(16, False)}<span style="position: absolute; top: 0; right: 2px; width: 7px; height: 7px; border-radius: 50%; background: #DC2626"></span></span>'
              f'<span class="tnum" style="font-weight: 500">Mon 23 Nov 9:41 PM</span></div>')
    macmenu = (f'<div style="position: absolute; top: 34px; right: 120px; display: flex; gap: 2px">'
               f'<div role="menu" aria-label="Connect menu bar menu" style="width: 260px; padding: 5px; border-radius: 10px; background: rgba(246,246,248,.92); backdrop-filter: blur(30px); box-shadow: 0 10px 30px rgba(0,0,0,.2), inset 0 0 0 .5px rgba(0,0,0,.15); color: #141824">'
               f'<div style="padding: 6px 12px 4px; font-size: 11px; font-weight: 700; color: #6B7280">JD Fusion · 6 unread</div>{menu_items}</div>'
               f'<div role="menu" aria-label="Pause notifications" style="width: 200px; margin-top: 206px; padding: 5px; border-radius: 10px; background: rgba(246,246,248,.92); box-shadow: 0 10px 30px rgba(0,0,0,.2); align-self: flex-start; color: #141824">{sub_}</div></div>')
    mac_side = (f'<div style="position: relative; flex: 1; height: 520px; border-radius: 16px; overflow: hidden; background: {WALL}; box-shadow: inset 0 0 0 1px rgba(0,0,0,.06)">{macbar}{macmenu}'
                f'<div style="position: absolute; left: 16px; bottom: 14px; font-size: 13px; font-weight: 700; color: #141824">macOS menu bar</div></div>')
    winitem = lambda l, right='', dot=None, sep=False: ((f'<div style="height: 1px; background: #E5E7EB; margin: 4px 0"></div>' if sep else '')
                                                       + f'<button role="menuitem" style="display: flex; align-items: center; gap: 10px; width: 100%; height: 32px; padding: 0 12px; border-radius: 6px; font-size: 13px; text-align: left">'
                                                       f'<span style="width: 12px; display: inline-flex">{("<span style=" + chr(34) + "width: 9px; height: 9px; border-radius: 50%; background: " + dot + chr(34) + "></span>") if dot else ""}</span><span style="flex: 1">{l}</span>{right}</button>')
    winmenu = (f'<div role="menu" aria-label="Connect tray menu" style="position: absolute; right: 70px; bottom: 56px; width: 250px; padding: 6px; border-radius: 10px; background: #FBFBFB; box-shadow: 0 10px 30px rgba(0,0,0,.22), inset 0 0 0 1px #E5E7EB; color: #141824">'
               + winitem('Open Connect') + winitem('Available', '✓', '#16A34A', True) + winitem('Busy', dot='#DC2626') + winitem('Away', dot='#F59E0B') + winitem('Do not disturb', dot='#DC2626') + winitem('Invisible', dot='#9CA3AF')
               + winitem('Pause notifications', '›', sep=True) + winitem('Switch organisation', '›') + winitem('Quit', sep=True) + '</div>')
    taskbar = (f'<div style="position: absolute; left: 0; right: 0; bottom: 0; height: 48px; background: rgba(243,243,243,.9); display: flex; align-items: center; padding: 0 12px; gap: 10px">'
               f'<span style="flex: 1"></span><span style="position: relative; width: 36px; height: 36px; border-radius: 6px; background: rgba(0,0,0,.06); display: flex; align-items: center; justify-content: center">{logo(22, False)}'
               f'<span class="tnum" style="position: absolute; top: 1px; right: 0; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: #C42B2B; color: #FFFFFF; font-size: 10px; font-weight: 700; display: flex; align-items: center; justify-content: center">6</span></span>'
               f'<span style="flex: 1"></span><span style="display: inline-flex; padding: 6px; border-radius: 6px; background: rgba(0,0,0,.08)">{logo(16, False)}</span><span class="tnum" style="font-size: 12px; color: #141824; text-align: right; line-height: 15px">9:41 PM<br>23-11-2026</span></div>')
    win_side = (f'<div style="position: relative; flex: 1; height: 520px; border-radius: 16px; overflow: hidden; background: linear-gradient(135deg,#BFD4F2,#DCE7F7); box-shadow: inset 0 0 0 1px rgba(0,0,0,.06)">{winmenu}{taskbar}'
                f'<div style="position: absolute; left: 16px; top: 14px; font-size: 13px; font-weight: 700; color: #141824">Windows system tray</div></div>')

    def dock(badge, muted=False):
        b = ''
        if badge:
            b = (f'<span class="tnum" style="position: absolute; top: -6px; right: -8px; min-width: 22px; height: 22px; padding: 0 6px; border-radius: 11px; background: {"#9CA3AF" if muted else "#EF4444"}; color: #FFFFFF; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; box-shadow: 0 0 0 2px #FFFFFF">{badge}</span>')
        return (f'<div style="display: flex; flex-direction: column; align-items: center; gap: 10px"><span style="position: relative; display: inline-flex; {"opacity: .65" if muted else ""}">{logo(56, False)}{b}</span>'
                f'<span style="font-size: 12px; color: {t["text2"]}">{"Muted · " + badge if muted else (badge or "No unread")}</span></div>')
    badges = card(t, f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 22px">{h(t, "Dock & taskbar badges", 16)}<span style="font-size: 13px; color: {t["text2"]}">Counts mentions + DMs only; muted channels never badge. Grey when notifications are paused.</span></div>'
                     f'<div style="display: flex; gap: 56px; padding: 0 10px">{dock(None)}{dock("1")}{dock("7")}{dock("9+")}{dock("9+", True)}</div>', 24)
    return raw(t, f'<div style="padding: 40px; display: flex; flex-direction: column; gap: 24px"><div style="display: flex; gap: 24px">{mac_side}{win_side}</div>{badges}</div>', 'Connect desktop · Tray, menu bar and badges')


def toasts():
    t = T
    def mac_n(title, body, actions='', reply=False):
        r = (f'<div style="display: flex; gap: 6px; margin-top: 10px"><label class="sr" for="mr">Reply</label><input id="mr" placeholder="Reply to Ravi…" style="flex: 1; height: 30px; border-radius: 8px; border: 0; padding: 0 10px; background: rgba(255,255,255,.75); font-size: 13px; outline: none">'
             f'<button style="height: 30px; padding: 0 12px; border-radius: 8px; background: #5B4FE9; color: #FFFFFF; font-size: 13px; font-weight: 600">Send</button></div>') if reply else ''
        return (f'<div role="alert" style="width: 380px; padding: 12px 14px; border-radius: 18px; background: rgba(246,246,248,.86); backdrop-filter: blur(30px); box-shadow: 0 10px 30px rgba(0,0,0,.18), inset 0 0 0 .5px rgba(0,0,0,.12); color: #141824">'
                f'<div style="display: flex; gap: 10px">{logo(34, False)}<div style="flex: 1; min-width: 0"><div style="display: flex"><strong style="flex: 1; font-size: 13px">{title}</strong><span style="font-size: 12px; color: #6B7280">now</span></div>'
                f'<div style="font-size: 13px; line-height: 18px; margin-top: 1px">{body}</div></div></div>{r}{actions}</div>')
    macact = lambda *a: '<div style="display: flex; gap: 6px; margin-top: 10px">' + ''.join(f'<button style="flex: 1; height: 30px; border-radius: 8px; background: rgba(0,0,0,.07); font-size: 13px; font-weight: 600">{x}</button>' for x in a) + '</div>'

    def win_n(title, body, actions, reply=False):
        r = (f'<div style="display: flex; gap: 6px; margin-top: 12px"><label class="sr" for="wr">Reply</label><input id="wr" placeholder="Type a reply" style="flex: 1; height: 32px; border-radius: 4px; border: 1px solid #D1D5DB; border-bottom: 2px solid #5B4FE9; padding: 0 10px; font-size: 13px; outline: none; background: #FFFFFF">'
             f'<button aria-label="Send" style="width: 32px; height: 32px; border-radius: 4px; background: #F3F4F6; display: flex; align-items: center; justify-content: center">{ic("send", 14, "#141824", 2)}</button></div>') if reply else ''
        return (f'<div role="alert" style="width: 380px; padding: 14px 16px; border-radius: 8px; background: #F9F9F9; box-shadow: 0 8px 24px rgba(0,0,0,.22), inset 0 0 0 1px #E5E7EB; color: #141824; font-family: \'Segoe UI\', {FONT}">'
                f'<div style="display: flex; align-items: center; gap: 8px; font-size: 12px; color: #4B5563">{logo(16, False)}Connect<span style="flex: 1"></span>{ic("more", 14, "#4B5563")}{ic("x", 14, "#4B5563")}</div>'
                f'<div style="display: flex; gap: 12px; margin-top: 10px">{avatar(t, "ravi" if reply else "priya", 40)}<div style="flex: 1; min-width: 0"><div style="font-size: 14px; font-weight: 600">{title}</div><div style="font-size: 13px; line-height: 18px; color: #374151">{body}</div></div></div>{r}'
                + ('<div style="display: flex; gap: 8px; margin-top: 12px">' + ''.join(f'<button style="flex: 1; height: 32px; border-radius: 4px; background: {"#5B4FE9" if i == 0 else "#EDEDED"}; color: {"#FFFFFF" if i == 0 else "#141824"}; font-size: 13px">{x}</button>' for i, x in enumerate(actions)) + '</div>' if actions else '') + '</div>')
    mac_col = (f'<div style="flex: 1; border-radius: 16px; background: {WALL}; padding: 28px; display: flex; flex-direction: column; gap: 14px; align-items: flex-end"><div style="align-self: flex-start; font-size: 13px; font-weight: 700">macOS</div>'
               + mac_n('Ravi Kumar', 'Can we move the GST note above the CTA? Want to close this before EOD.', reply=True)
               + mac_n('Priya mentioned you in #product-launch', '@Amit launch checklist is ready for your review')
               + mac_n('New task · CX-160', 'Review launch checklist · due today 6:00 PM · from Priya', macact('Accept', 'Open')) + '</div>')
    win_col = (f'<div style="flex: 1; border-radius: 16px; background: linear-gradient(135deg,#BFD4F2,#DCE7F7); padding: 28px; display: flex; flex-direction: column; gap: 14px; align-items: flex-end"><div style="align-self: flex-start; font-size: 13px; font-weight: 700">Windows</div>'
               + win_n('Ravi Kumar', 'Can we move the GST note above the CTA?', [], True)
               + win_n('Priya mentioned you in #product-launch', '@Amit launch checklist is ready for your review', ['Open', 'Mark read'])
               + win_n('New task · CX-160', 'Review launch checklist · due today 6:00 PM', ['Accept', 'Open']) + '</div>')
    return raw(t, f'<div style="height: 100%; padding: 40px; display: flex; gap: 24px">{mac_col}{win_col}</div>', 'Connect desktop · Native notifications')


def offline():
    t = T
    hd = ch_header(t)
    banner = (f'<div role="status" style="display: flex; align-items: center; gap: 10px; padding: 10px 20px; background: {t["warnTint"]}; color: {t["warning"]}; font-size: 13px; font-weight: 600; border-bottom: 1px solid {t["border"]}">'
              f'{ic("alert", 16, t["warning"], 2)}<span style="flex: 1">You’re offline — messages will send when you reconnect.</span><span class="tnum" style="font-weight: 500">Retrying in 8s</span>{btn(t, "Retry now", "s", hgt=28, fs=12)}</div>')
    pending = outgoing(t, '', ['Pushing the final copy now, will ping when it’s live.'], status='sending', show_time=False)
    msgs = ch_msgs(t)
    idx = msgs.rfind('</div></div>')
    msgs = msgs[:idx] + pending + msgs[idx:]
    msgs = msgs.replace('<div class="msg" style="padding: 4px 8px; margin: 0 -8px">', '<div class="msg" style="padding: 4px 8px; margin: 0 -8px">', 1)
    comp = ch_composer(t).replace('Message #product-launch', 'Message #product-launch (will send when online)')
    center = hd + banner + msgs.replace(f'background: {t["well"]}"><div role="log"', f'background: {t["well"]}; opacity: 1"><div role="log"', 1) + comp
    base = page('Connect desktop · Offline', app_body(t, center=center), state_css(t), P1440)
    pill_ = (f'<div role="status" style="position: absolute; top: 18px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 14px; border-radius: 999px; background: #141824; color: #FFFFFF; font-size: 13px; font-weight: 600; box-shadow: {t["shadow"]}">'
             f'<span class="sk" style="display: inline-flex">{ic("loader", 15, "#C7C2FF", 2.2)}</span>Reconnecting…</div>')
    return inject(base, pill_)


def error_page():
    t = T
    inner = (f'<div style="height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 40px">'
             f'<div style="position: relative; width: 120px; height: 120px; border-radius: 32px; background: {t["surface"]}; border: 1px solid {t["border"]}; display: flex; align-items: center; justify-content: center">{logo(56, False)}'
             f'<span style="position: absolute; right: -10px; bottom: -10px; width: 40px; height: 40px; border-radius: 50%; background: {t["dangerTint"]}; box-shadow: 0 0 0 4px {t["bg"]}; display: flex; align-items: center; justify-content: center">{ic("alert", 20, t["danger"], 2)}</span></div>'
             f'<h1 style="margin: 28px 0 8px; font-size: 26px; line-height: 32px; font-weight: 700">Connect couldn’t reach the server</h1>'
             f'<p style="margin: 0; max-width: 460px; font-size: 15px; line-height: 22px; color: {t["text2"]}">Your messages are safe. Check your internet or VPN, then try again. If your company uses a proxy, it may be blocking app.jdconnect.in.</p>'
             f'<div style="display: flex; gap: 10px; margin-top: 24px">{btn(t, "Retry", "p", "loader", hgt=42, fs=14)}{btn(t, "Share logs", "s", "download", hgt=42, fs=14)}</div>'
             f'<div class="tnum" style="margin-top: 28px; padding: 10px 14px; border-radius: 10px; background: {t["surface"]}; border: 1px solid {t["border"]}; font-family: {MONO}; font-size: 12px; color: {t["text2"]}">ERR_CONNECTION_TIMED_OUT · wss://rt.jdconnect.in · Connect 1.2.4 (desktop) · 21:41:07 IST</div>'
             f'<a href="#" style="margin-top: 14px; font-size: 13px; font-weight: 600">Check status.jdconnect.in</a></div>')
    return raw(t, inner, 'Connect desktop · Server unreachable')


def popout():
    t = T
    w, hgt = 480, 760
    bar = (f'<div style="height: 40px; display: flex; align-items: center; gap: 10px; padding: 0 12px 0 18px; background: {t["surface"]}; border-bottom: 1px solid {t["border"]}; position: relative">'
           f'<div aria-hidden="true" style="display: flex; gap: 8px">' + ''.join(f'<span style="width: 12px; height: 12px; border-radius: 50%; background: {c}"></span>' for c in ['#FF5F57', '#FEBC2E', '#28C840']) + '</div>'
           f'<span style="flex: 1; text-align: center; font-size: 13px; font-weight: 600">Ravi Kumar</span><button class="ib" aria-label="Return to main window" title="Return to main window" style="width: 28px; height: 28px">{ic("panel", 15)}</button></div>')
    hd = (f'<div style="display: flex; align-items: center; gap: 10px; padding: 12px 16px; background: {t["surface"]}; border-bottom: 1px solid {t["border"]}">{avatar(t, "ravi", 36, "online")}'
          f'<div style="flex: 1"><div style="font-size: 15px; font-weight: 700">Ravi Kumar</div><div style="font-size: 12px; color: {t["text2"]}">🏗️ Shipping the pricing page · 4:12 PM</div></div>{ibtn(t, "newtask", "Assign task")}{ibtn(t, "pin", "Keep on top", on=True)}</div>')
    m = (f'<div class="scroll" style="flex: 1; overflow-y: auto; display: flex; flex-direction: column-reverse; background: {t["well"]}"><div style="padding: 10px 16px">'
         + date_divider(t, 'Today') + incoming(t, 'ravi', '10:31 AM', [bubble_in(t, 'On it — will share the draft by EOD.')])
         + outgoing(t, '10:33 AM', ['Thanks! Keep the GST line above the button on mobile too.'], status=None, show_time=False)
         + incoming(t, 'ravi', '4:10 PM', [bubble_in(t, 'Done. Here’s the latest:'), file_attach(t, 'pricing-copy-v5.docx', 'DOCX · 66 KB', 'DOC').replace('width: 340px', 'width: 320px')])
         + outgoing(t, '4:12 PM', ['Perfect, approving now.'], status='read') + '</div></div>')
    comp = (f'<div style="padding: 10px 14px 14px; background: {t["well"]}"><div class="composer" style="display: flex; align-items: center; gap: 6px; border: 1px solid {t["border2"]}; border-radius: 14px; background: {t["surface"]}; padding: 4px 4px 4px 8px">'
            f'{ibtn(t, "plus", "Attach", 32)}<label class="sr" for="po">Message Ravi</label><input id="po" placeholder="Message Ravi" style="flex: 1; border: 0; outline: none; background: transparent; font-size: 14px; height: 34px">'
            f'{ibtn(t, "smile", "Emoji", 32)}<button class="btn-p" aria-label="Send" style="width: 36px; height: 34px">{ic("send", 15, "#FFFFFF", 2)}</button></div></div>')
    win_ = (f'<div style="width: {w}px; height: {hgt}px; border-radius: 12px; overflow: hidden; display: flex; flex-direction: column; background: {t["surface"]}; box-shadow: 0 30px 80px rgba(20,24,36,.3), 0 0 0 1px rgba(0,0,0,.08)">{bar}{hd}{m}{comp}</div>')
    note = (f'<div style="max-width: 360px"><h1 style="margin: 0 0 8px; font-size: 22px; font-weight: 700">Pop-out conversation</h1>'
            f'<p style="margin: 0; font-size: 14px; line-height: 21px; color: {t["text2"]}">Opens one DM or channel in its own small window from the conversation menu or ⌘⇧O. Pin keeps it above other apps. Closing it returns the chat to the main window; unread state stays in sync.</p></div>')
    return raw(t, f'<div style="height: 100%; display: flex; align-items: center; justify-content: center; gap: 64px; background: {WALL}">{win_}{note}</div>', 'Connect desktop · Pop-out window')


def update():
    t = T
    card_ = (f'<div role="alertdialog" aria-label="Update available" style="position: absolute; left: 88px; bottom: 24px; width: 320px; padding: 16px; border-radius: 16px; background: {t["surface"]}; border: 1px solid {t["border"]}; box-shadow: {t["shadow"]}">'
             f'<div style="display: flex; gap: 12px">{logo(40, False)}<div style="flex: 1"><div style="font-size: 15px; font-weight: 700">Connect 1.3 is ready</div>'
             f'<div style="font-size: 13px; line-height: 19px; color: {t["text2"]}; margin-top: 2px">Faster search, message scheduling and a fix for notification delays on Windows.</div>'
             f'<a href="#" style="display: inline-block; font-size: 13px; font-weight: 600; margin-top: 6px">What’s new</a></div>'
             f'<button class="ib" aria-label="Dismiss" style="width: 26px; height: 26px; margin: -4px -4px 0 0">{ic("x", 14)}</button></div>'
             f'<div style="display: flex; gap: 8px; margin-top: 14px">{btn(t, "Restart to update", "p", hgt=34, extra="flex: 1")}{btn(t, "Later", "s", hgt=34)}</div>'
             f'<div style="font-size: 12px; color: {t["muted"]}; margin-top: 10px">Drafts are saved. Restart takes about 5 seconds.</div></div>')
    base = page('Connect desktop · Update available', app_body(t), state_css(t), P1440)
    return inject(base, card_)


def risks():
    t = T
    R = [
        ('Scope', 'high', 'This is Slack + Asana + an admin suite. As a solo build it will not ship in one go.', 'Cut an MVP: chat, threads, tasks list/board, task cards in chat, web + Android. Defer manager dashboard, website connector, Linux/iOS desktop polish, AI summaries.'),
        ('Push reliability (Android, India)', 'high', 'Xiaomi, Oppo, Vivo, Realme battery optimisation routinely kills FCM delivery. For a chat app this is the #1 churn reason.', 'Budget for OEM-specific onboarding ("allow autostart"), high-priority FCM, and the Notification health screen from day one — it is not a nice-to-have.'),
        ('Notification health accuracy', 'med', 'iOS (APNs) gives no delivery receipt. "Delivered" needs a device-side ack, which needs a Notification Service Extension.', 'Show "last confirmed" not "delivered"; label iOS as estimated until the extension ships.'),
        ('WhatsApp/SMS escalation', 'high', 'SMS in India needs TRAI DLT registration + approved templates; WhatsApp Business API needs Meta-approved templates and costs per conversation.', 'Ship WhatsApp only, behind Business plan, with a monthly cap. Confirm current Meta pricing before promising it.'),
        ('AI summaries', 'med', 'One wrong summary of an escalation kills trust; enterprise buyers will ask where data is processed (DPDP Act 2023).', 'Admin toggle per org, "based on N messages" with source links, no summaries in DMs by default.'),
        ('Manager dashboard / workload', 'med', '"Overdue by person" + "avg completion time" can read as surveillance and invites gaming.', 'Decide visibility (managers see only direct reports), and show team-level trends by default.'),
        ('Natural-language quick add', 'med', '"Fri 5pm", "05/06", and IST vs US time zones are ambiguous; wrong due dates erode trust fast.', 'Always show the parsed chips before saving (as designed); store UTC + creator TZ; DD/MM by org locale.'),
        ('Imports from Zoho Cliq / Slack', 'unknown', 'Slack offers workspace exports (history depends on plan). Zoho Cliq export depth is unverified.', 'Verify Cliq’s export/API before showing that card; otherwise ship "Import users via CSV" only.'),
        ('Website connector', 'high', 'Scraping logged-in portals breaks on every layout change, may breach site ToS, and stores third-party credentials.', 'Keep it Beta, Business-only, or drop from v1. Prefer webhooks/API.'),
        ('Active-user billing', 'med', '"Pay only for active users" needs a precise definition and makes revenue less predictable; Razorpay subscriptions are fixed-amount, so variable seats need invoice-based billing.', 'Define active (e.g. ≥1 message or task action in the month). Capture GSTIN at checkout; prices shown are placeholders.'),
        ('Roles: Guest vs Client', 'med', 'Two external roles plus multi-org guest access multiply permission edge cases and data-leak risk.', 'Merge into one "Guest" role for v1 with per-channel and per-project sharing.'),
        ('Indian languages', 'low', 'Plus Jakarta Sans has no Devanagari/Tamil glyphs; UI will fall back unevenly.', 'Pair with Noto Sans Devanagari / Noto Sans Tamil in the font stack; test truncation with longer strings.'),
        ('Desktop distribution', 'med', 'Signed builds need an Apple Developer account and a Windows code-signing certificate; unsigned apps trigger SmartScreen/Gatekeeper warnings.', 'Start with web + PWA install; ship signed desktop once retention justifies the cost.'),
        ('No calls', 'low', 'Cliq/Slack buyers may expect huddles; RFPs will list it.', 'Position as "async-first"; add a Google Meet / Zoom link integration instead of native calls.'),
        ('Brand & reference', 'low', 'Indigo, logo mark and "JD Fusion" content are placeholders; the slothui reference image was never attached.', 'Send final brand colours + logo; I’ll swap tokens across all boards.'),
    ]
    sev = {'high': ('High', 'danger'), 'med': ('Medium', 'warning'), 'low': ('Low', 'neutral'), 'unknown': ('Unknown', 'info')}
    rows = ''.join(
        f'<div style="display: grid; grid-template-columns: 40px 240px 100px minmax(0, 1fr) minmax(0, 1fr); gap: 18px; padding: 16px 0; border-top: 1px solid {t["border"]}; align-items: start">'
        f'<span class="tnum" style="font-family: {MONO}; font-size: 12px; color: {t["muted"]}; padding-top: 2px">R{i+1:02d}</span><strong style="font-size: 15px">{a}</strong>'
        f'<span>{pill(t, sev[s][0], sev[s][1])}</span><span style="font-size: 14px; line-height: 21px">{b}</span><span style="font-size: 14px; line-height: 21px; color: {t["text2"]}">{c}</span></div>'
        for i, (a, s, b, c) in enumerate(R))
    head = (f'<div style="display: grid; grid-template-columns: 40px 240px 100px minmax(0, 1fr) minmax(0, 1fr); gap: 18px; padding-bottom: 10px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}">'
            f'<span>#</span><span>Area</span><span>Severity</span><span>Risk</span><span>Suggested decision</span></div>')
    inner = (f'<div style="padding: 56px 64px">{logo(32, True, t["text"])}<h1 style="margin: 22px 0 6px; font-size: 28px; line-height: 34px; font-weight: 700">Risks & open decisions</h1>'
             f'<p style="margin: 0 0 28px; font-size: 15px; color: {t["text2"]}">Recorded while designing all 7 prompts — to discuss before Phase 0. Severity = impact × likelihood for a solo build.</p>'
             + card(t, head + rows, 28) + '</div>')
    return fixed(t, inner, 'Connect · Risks & open decisions', 1440, 1900)


SCREENS = [('DMac', mac, 'Desktop · macOS window', 900), ('DWindows', win, 'Desktop · Windows window', 900), ('DTray', tray, 'Desktop · Tray, menu bar, badges', 900),
           ('DToasts', toasts, 'Desktop · Native notifications', 900), ('DOffline', offline, 'Desktop · Offline / reconnecting', 900), ('DError', error_page, 'Desktop · Server unreachable', 900),
           ('DPopout', popout, 'Desktop · Pop-out window', 900), ('DUpdate', update, 'Desktop · Update available', 900)]

if __name__ == '__main__':
    import sys
    for n, f, _, _ in SCREENS:
        open(f'{sys.argv[1]}/{n}.dc.html', 'w').write(f())
    open(f'{sys.argv[1]}/Risks.dc.html', 'w').write(risks())

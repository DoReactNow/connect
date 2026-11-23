from common import *


def pill(t, text, kind='brand', size=12):
    m = {'brand': (t['tint'], t['brandText']), 'success': (t['successTint'], t['success']),
         'warning': (t['warnTint'], t['warning']), 'danger': (t['dangerTint'], t['danger']),
         'info': (t['infoTint'], t['info']), 'neutral': (t['hover'], t['text2']),
         'solid': (t['brand'], '#FFFFFF'), 'red': ('#C42B2B' if t['name'] == 'light' else '#D93A3A', '#FFFFFF')}
    bg, fg = m[kind]
    return (f'<span class="tnum" style="display: inline-flex; align-items: center; gap: 4px; height: {size+8}px; padding: 0 {7 if size<13 else 9}px; '
            f'border-radius: 999px; background: {bg}; color: {fg}; font-size: {size}px; font-weight: 700; line-height: 1; white-space: nowrap">{text}</span>')


def count(t, n, kind='solid'):
    return pill(t, n, kind, 11)


def mention(t, who):
    return (f'<span style="background: {t["tint"]}; color: {t["brandText"]}; padding: 1px 4px; border-radius: 5px; font-weight: 600">@{who}</span>')


def name_line(t, name, time, extra=''):
    return (f'<div style="display: flex; align-items: baseline; gap: 8px; margin-bottom: 4px">'
            f'<span style="font-size: 14px; font-weight: 700; color: {t["text"]}">{name}</span>'
            f'<span class="tnum" style="font-size: 12px; color: {t["muted"]}">{time}</span>{extra}</div>')


def bubble_in(t, html, extra_style=''):
    return (f'<div style="display: inline-block; max-width: 560px; background: {t["raised"] if t["name"]=="dark" else t["surface"]}; border: 1px solid {t["border"]}; '
            f'border-radius: 4px 14px 14px 14px; padding: 10px 14px; font-size: 14px; line-height: 20px; color: {t["text"]}{extra_style}">{html}</div>')


def incoming(t, who, time, bubbles, presence=None, first=True, after=''):
    """bubbles: list of html strings (each is a full block, bubble or attachment)"""
    name = PEOPLE[who][0]
    av = avatar(t, who, 36, presence, ring=t['well']) if first else '<span style="width: 36px; flex: 0 0 36px"></span>'
    head = name_line(t, name, time) if first else ''
    inner = ''.join(f'<div style="margin-top: 4px">{b}</div>' for b in bubbles)
    return (f'<div class="msg" style="display: flex; gap: 12px; padding: 6px 8px; margin: 0 -8px">{av}'
            f'<div style="min-width: 0; flex: 1 1 auto">{head}{inner}{after}</div></div>')


def outgoing(t, time, bubbles, status=None, show_time=True):
    inner = ''.join(
        f'<div style="display: flex; justify-content: flex-end; margin-top: 4px"><div style="max-width: 520px; background: {t["brand"]}; color: #FFFFFF; '
        f'border-radius: 14px 14px 4px 14px; padding: 10px 14px; font-size: 14px; line-height: 20px">{b}</div></div>'
        for b in bubbles)
    tail = ''
    if status or show_time:
        st = ''
        if status == 'read':
            st = f'<span style="display: inline-flex; align-items: center; gap: 4px; color: {t["brandText"]}">{ic("checks", 14, t["brandText"], 2)}Read</span>'
        elif status == 'sent':
            st = f'<span style="display: inline-flex; align-items: center; gap: 4px">{ic("check", 14, t["muted"], 2)}Sent</span>'
        elif status == 'sending':
            st = f'<span style="display: inline-flex; align-items: center; gap: 4px">{ic("clock", 13, t["muted"], 2)}Sending…</span>'
        tm = f'<span class="tnum">{time}</span>' if show_time else ''
        sep = '<span aria-hidden="true">·</span>' if (st and tm) else ''
        tail = (f'<div style="display: flex; justify-content: flex-end; gap: 6px; margin-top: 4px; font-size: 12px; color: {t["muted"]}">{tm}{sep}{st}</div>')
    return f'<div class="msg" style="padding: 4px 8px; margin: 0 -8px">{inner}{tail}</div>'


def date_divider(t, label):
    return (f'<div role="separator" style="display: flex; align-items: center; gap: 12px; margin: 14px 0">'
            f'<span style="flex: 1; height: 1px; background: {t["border"]}"></span>'
            f'<span style="font-size: 12px; font-weight: 600; color: {t["text2"]}; padding: 4px 12px; border-radius: 999px; background: {t["surface"]}; border: 1px solid {t["border"]}">{label}</span>'
            f'<span style="flex: 1; height: 1px; background: {t["border"]}"></span></div>')


def new_divider(t):
    c = t['danger']
    return (f'<div role="separator" aria-label="New messages" style="display: flex; align-items: center; gap: 10px; margin: 12px 0">'
            f'<span style="flex: 1; height: 1px; background: {c}"></span>'
            f'<span style="font-size: 12px; font-weight: 700; color: {c}">New messages</span></div>')


def system_msg(t, html, time):
    return (f'<div style="display: flex; align-items: center; justify-content: center; gap: 8px; margin: 8px 0; font-size: 13px; color: {t["text2"]}">'
            f'{ic("userplus", 15, t["muted"])}<span>{html}</span><span class="tnum" style="color: {t["muted"]}; font-size: 12px">{time}</span></div>')


def reactions(t, items, add=True):
    out = []
    for emo, n, mine in items:
        cls = 'rx rx-on' if mine else 'rx'
        lab = f'{n} reactions, {"including you" if mine else "react"}'
        out.append(f'<button class="{cls}" aria-pressed="{"true" if mine else "false"}" aria-label="{emo} {lab}" style="height: 26px; padding: 0 9px; font-size: 12px">'
                   f'<span style="font-size: 14px">{emo}</span><span class="tnum">{n}</span></button>')
    if add:
        out.append(f'<button class="rx" aria-label="Add reaction" style="height: 26px; width: 32px; justify-content: center">{ic("smile", 15)}</button>')
    return f'<div style="display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px">{"".join(out)}</div>'


def thread_summary(t, keys, n, last):
    return (f'<button class="row" style="gap: 8px; width: auto; padding: 4px 8px 4px 4px; margin-top: 6px; margin-left: -4px">'
            f'{stack(t, keys, 20, ring=t["well"])}'
            f'<span style="font-size: 13px; font-weight: 700; color: {t["brandText"]}">{n} replies</span>'
            f'<span class="tnum" style="font-size: 12px; color: {t["muted"]}">Last reply {last}</span>'
            f'{ic("right", 14, t["muted"])}</button>')


def link_preview(t, site, title, desc):
    return (f'<a href="#" style="display: flex; gap: 12px; max-width: 440px; padding: 12px; border-radius: 12px; background: {t["raised"] if t["name"]=="dark" else t["surface"]}; '
            f'border: 1px solid {t["border"]}; text-decoration: none; color: {t["text"]}">'
            f'<span style="flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px">'
            f'<span style="font-size: 12px; color: {t["muted"]}; display: flex; align-items: center; gap: 6px">{logo(14, False)}{site}</span>'
            f'<span style="font-size: 14px; font-weight: 700; color: {t["brandText"]}">{title}</span>'
            f'<span style="font-size: 13px; line-height: 18px; color: {t["text2"]}">{desc}</span></span>'
            f'<span aria-hidden="true" style="flex: 0 0 72px; height: 72px; border-radius: 10px; background: {t["tint"]}; display: flex; align-items: center; justify-content: center; color: {t["brandText"]}">'
            f'<span style="font-size: 20px; font-weight: 800">₹</span></span></a>')


def image_attach(t, fname, meta, w=300, h=172):
    # Mini mock of a pricing page (drawn, not a photo)
    s = t['surface'] if t['name'] == 'light' else '#232836'
    col = lambda hl: (f'<span style="flex: 1; display: flex; flex-direction: column; gap: 5px; padding: 9px; border-radius: 8px; '
                      f'background: {s}; border: 1px solid {t["brand"] if hl else t["border"]}">'
                      f'<span style="height: 5px; width: 50%; border-radius: 3px; background: {t["border2"]}"></span>'
                      f'<span style="height: 10px; width: 70%; border-radius: 3px; background: {t["text2"] if not hl else t["brand"]}; opacity: .8"></span>'
                      f'<span style="height: 4px; width: 90%; border-radius: 3px; background: {t["border"]}"></span>'
                      f'<span style="height: 4px; width: 80%; border-radius: 3px; background: {t["border"]}"></span>'
                      f'<span style="height: 4px; width: 85%; border-radius: 3px; background: {t["border"]}"></span>'
                      f'<span style="margin-top: auto; height: 14px; border-radius: 4px; background: {t["brand"] if hl else t["border2"]}"></span></span>')
    return (f'<figure style="margin: 0; display: inline-flex; flex-direction: column; gap: 6px">'
            f'<span role="img" aria-label="Screenshot preview: pricing page draft" style="width: {w}px; height: {h}px; border-radius: 12px; border: 1px solid {t["border"]}; '
            f'background: {t["tint"]}; padding: 14px; display: flex; flex-direction: column; gap: 10px">'
            f'<span style="display: flex; gap: 6px; align-items: center"><span style="width: 36px; height: 6px; border-radius: 3px; background: {t["brand"]}"></span>'
            f'<span style="flex: 1"></span><span style="width: 18px; height: 6px; border-radius: 3px; background: {t["border2"]}"></span><span style="width: 18px; height: 6px; border-radius: 3px; background: {t["border2"]}"></span></span>'
            f'<span style="display: flex; gap: 8px; flex: 1">{col(False)}{col(True)}{col(False)}</span></span>'
            f'<figcaption style="font-size: 12px; color: {t["muted"]}; display: flex; align-items: center; gap: 6px">{ic("image", 13, t["muted"])}{fname} · {meta}</figcaption></figure>')


def file_attach(t, fname, meta, kind='PDF'):
    return (f'<div style="display: flex; align-items: center; gap: 12px; width: 340px; padding: 10px 10px 10px 12px; border-radius: 12px; '
            f'background: {t["raised"] if t["name"]=="dark" else t["surface"]}; border: 1px solid {t["border"]}">'
            f'<span aria-hidden="true" style="flex: 0 0 40px; height: 40px; border-radius: 10px; background: {t["dangerTint"]}; color: {t["danger"]}; '
            f'display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: 9px; font-weight: 800">{ic("file", 16, t["danger"])}{kind}</span>'
            f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px">'
            f'<span style="font-size: 14px; font-weight: 600; color: {t["text"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{fname}</span>'
            f'<span class="tnum" style="font-size: 12px; color: {t["muted"]}">{meta}</span></span>'
            f'<button class="ib" aria-label="Download {fname}" style="width: 36px; height: 36px">{ic("download", 17)}</button></div>')


def quote(t, who, text, on_brand=True):
    bg = t['quote'] if on_brand else t['hover']
    bar = 'rgba(255,255,255,.7)' if on_brand else t['brand']
    col = '#FFFFFF' if on_brand else t['text']
    sub = 'rgba(255,255,255,.85)' if on_brand else t['text2']
    return (f'<div style="display: flex; gap: 8px; padding: 6px 10px 6px 8px; border-radius: 8px; background: {bg}; margin-bottom: 6px">'
            f'<span aria-hidden="true" style="flex: 0 0 3px; border-radius: 3px; background: {bar}"></span>'
            f'<span style="display: flex; flex-direction: column; gap: 1px; min-width: 0"><span style="font-size: 12px; font-weight: 700; color: {col}">{who}</span>'
            f'<span style="font-size: 12px; line-height: 16px; color: {sub}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 380px">{text}</span></span></div>')


STATUS = {
    'todo': ('To do', 'neutral', 'offline'), 'progress': ('In progress', 'info', 'info'),
    'review': ('In review', 'warning', 'away'), 'done': ('Done', 'success', 'online'),
}


def task_card(t, num, title, who, due, due_kind, prio, status, actions, w=440, note=None):
    label, kind, barkey = STATUS[status]
    bar = t[barkey]
    pc = {'High': t['danger'], 'Medium': t['warning'], 'Low': t['muted'], 'Urgent': t['danger']}[prio]
    dk = {'normal': 'neutral', 'soon': 'warning', 'overdue': 'danger', 'done': 'success'}[due_kind]
    btns = []
    for a in actions:
        if a == 'Start':
            btns.append(f'<button class="btn-s" style="height: 32px; padding: 0 12px; font-size: 13px">{ic("play", 13)}Start</button>')
        elif a == 'Mark done':
            btns.append(f'<button class="btn-p" style="height: 32px; padding: 0 12px; font-size: 13px">{ic("check", 14, "#FFFFFF", 2)}Mark done</button>')
        elif a == 'Open':
            btns.append(f'<button class="btn-g" style="height: 32px; padding: 0 10px; font-size: 13px">Open</button>')
        elif a == 'Reopen':
            btns.append(f'<button class="btn-s" style="height: 32px; padding: 0 12px; font-size: 13px">Reopen</button>')
    ttl_style = f'text-decoration: line-through; color: {t["text2"]}' if status == 'done' else f'color: {t["text"]}'
    return (f'<article aria-label="Task {num}" style="display: flex; width: {w}px; max-width: 100%; border-radius: 12px; overflow: hidden; '
            f'background: {t["raised"] if t["name"]=="dark" else t["surface"]}; border: 1px solid {t["border"]}">'
            f'<span aria-hidden="true" style="flex: 0 0 4px; background: {bar}"></span>'
            f'<div style="flex: 1; min-width: 0; padding: 12px 14px; display: flex; flex-direction: column; gap: 8px">'
            f'<div style="display: flex; align-items: center; gap: 8px">'
            f'<span class="tnum" style="font-family: {MONO}; font-size: 12px; font-weight: 500; color: {t["muted"]}">{num}</span>'
            f'<span style="flex: 1"></span>'
            f'<span style="display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 600; color: {pc}">{ic("flag", 13, pc, 2)}{prio}</span>'
            f'{pill(t, label, kind)}</div>'
            f'<div style="font-size: 15px; font-weight: 700; line-height: 20px; {ttl_style}">{title}</div>'
            f'<div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap">'
            f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px; color: {t["text2"]}">{avatar(t, who, 20)}{PEOPLE[who][0]}</span>'
            f'{pill(t, ic("calendar", 12, "currentColor", 2) + due, dk)}'
            + (f'<span style="font-size: 12px; color: {t["muted"]}">{note}</span>' if note else '') +
            f'<span style="flex: 1"></span><span style="display: flex; gap: 6px">{"".join(btns)}</span></div>'
            f'</div></article>')


def code_block(t, lines):
    return (f'<pre style="margin: 0; padding: 12px 14px; border-radius: 10px; background: {t["code"]}; border: 1px solid {t["border"]}; '
            f'font-family: {MONO}; font-size: 12.5px; line-height: 19px; color: {t["text"]}; overflow-x: auto; white-space: pre">{lines}</pre>')


def typing(t, who_text):
    d = lambda c: f'<span class="{c}" style="width: 5px; height: 5px; border-radius: 50%; background: {t["muted"]}"></span>'
    return (f'<div aria-live="polite" style="display: flex; align-items: center; gap: 8px; height: 20px; font-size: 12px; color: {t["text2"]}">'
            f'<span aria-hidden="true" style="display: inline-flex; gap: 3px">{d("dot1")}{d("dot2")}{d("dot3")}</span>{who_text}</div>')

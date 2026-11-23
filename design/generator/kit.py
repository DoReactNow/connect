from parts import *
from main import rail, app_body, details, header as ch_header, messages as ch_messages, composer as ch_composer, conv_list

P1440 = '{"$preview":{"width":1440,"height":900}}'
PROJ = {'Website Revamp': '#0EA5E9', 'Product Launch': '#7C3AED', 'Billing': '#F97316', 'Sales Ops': '#16A34A', 'Hiring': '#DB2777'}


def shell(t, active, inner, title, h=900, props=None, leads=False):
    body = (f'<div style="height: {h}px; display: flex; background: {t["bg"]}; font-family: {FONT}; color: {t["text"]}; font-size: 14px; line-height: 20px; overflow: hidden; position: relative">'
            f'{rail(t, active, leads)}{inner}</div>')
    return page(title, body, state_css(t), props or '{"$preview":{"width":1440,"height":%d}}' % h)


def raw(t, inner, title, w=1440, h=900, bg=None):
    body = (f'<div style="width: 100%; height: {h}px; background: {bg or t["bg"]}; font-family: {FONT}; color: {t["text"]}; font-size: 14px; line-height: 20px; overflow: hidden; position: relative">{inner}</div>')
    return page(title, body, state_css(t), '{"$preview":{"width":%d,"height":%d}}' % (w, h))


def fixed(t, inner, title, w, h, bg=None):
    body = (f'<div style="width: {w}px; height: {h}px; background: {bg or t["bg"]}; font-family: {FONT}; color: {t["text"]}; font-size: 14px; line-height: 20px; overflow: hidden; position: relative">{inner}</div>')
    return page(title, body, state_css(t), '{"$preview":{"width":%d,"height":%d}}' % (w, h))


def card(t, inner, pad=20, extra=''):
    return f'<section style="background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; padding: {pad}px; {extra}">{inner}</section>'


def h(t, s, size=15, tag='h2', mb=0):
    return f'<{tag} style="margin: 0 0 {mb}px; font-size: {size}px; line-height: {round(size*1.35)}px; font-weight: 700; color: {t["text"]}">{s}</{tag}>'


def sub(t, s, mt=2):
    return f'<p style="margin: {mt}px 0 0; font-size: 13px; line-height: 19px; color: {t["text2"]}">{s}</p>'


def btn(t, label, kind='s', icon=None, hgt=34, fs=13, extra=''):
    col = '#FFFFFF' if kind in ('p', 'd') else 'currentColor'
    i = ic(icon, 15, col, 2) if icon else ''
    return f'<button class="btn-{kind}" style="height: {hgt}px; padding: 0 {12 if label else 0}px; font-size: {fs}px; gap: 6px; {extra}">{i}{label}</button>'


def ibtn(t, icon, label, size=32, on=False):
    return f'<button class="ib{" ib-on" if on else ""}" aria-label="{label}" title="{label}" style="width: {size}px; height: {size}px">{ic(icon, 17)}</button>'


def toggle(t, on, label=None, lid=None):
    knob = (f'<span aria-hidden="true" style="width: 36px; height: 20px; flex: 0 0 36px; border-radius: 999px; padding: 2px; background: {t["brand"] if on else t["border2"]}; display: flex; justify-content: {"flex-end" if on else "flex-start"}">'
            f'<span style="width: 16px; height: 16px; border-radius: 50%; background: #FFFFFF; box-shadow: 0 1px 2px rgba(0,0,0,.2)"></span></span>')
    inp = f'<input type="checkbox" role="switch" class="sr"{" checked" if on else ""}{f" aria-label={chr(34)}{label}{chr(34)}" if label else ""}>'
    return f'<label style="display: inline-flex; align-items: center; gap: 10px">{inp}{knob}</label>'


def checkbox(t, on, label='', size=18):
    box = (f'<span aria-hidden="true" style="width: {size}px; height: {size}px; flex: 0 0 {size}px; border-radius: 5px; display: inline-flex; align-items: center; justify-content: center; '
           + (f'background: {t["brand"]}">{ic("check", size-5, "#FFFFFF", 3)}' if on else f'box-shadow: inset 0 0 0 1.5px {t["border2"]}">') + '</span>')
    return f'<label style="display: inline-flex; align-items: center; gap: 10px; font-size: 14px"><input type="checkbox" class="sr"{" checked" if on else ""}>{box}{label}</label>'


def circlecheck(t, done=False, label='Complete task'):
    if done:
        return (f'<button aria-label="{label}" aria-pressed="true" style="width: 18px; height: 18px; flex: 0 0 18px; border-radius: 50%; background: {t["online"]}; display: flex; align-items: center; justify-content: center">{ic("check", 12, "#FFFFFF", 3)}</button>')
    return f'<button aria-label="{label}" style="width: 18px; height: 18px; flex: 0 0 18px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px {t["border2"]}"></button>'


def field(t, lid, label, value='', ph='', w='100%', helper='', state='', prefix=''):
    bc = {'focus': t['brand'], 'error': t['danger']}.get(state, t['border2'])
    sh = f'box-shadow: 0 0 0 3px {t["tint"]};' if state == 'focus' else ''
    pre = (f'<span style="position: absolute; left: 12px; color: {t["muted"]}; display: flex; font-size: 14px">{prefix}</span>' if prefix else '')
    return (f'<div style="display: flex; flex-direction: column; gap: 6px; width: {w}"><label for="{lid}" style="font-size: 13px; font-weight: 600; color: {t["text"]}">{label}</label>'
            f'<div style="position: relative; display: flex; align-items: center">{pre}<input id="{lid}" class="field" value="{value}" placeholder="{ph}" style="width: 100%; height: 40px; padding: 0 12px 0 {36 if prefix else 12}px; font-size: 14px; border-color: {bc}; {sh}"></div>'
            + (f'<span style="font-size: 12px; color: {t["danger"] if state=="error" else t["muted"]}">{helper}</span>' if helper else '') + '</div>')


def select(t, lid, label, value, w='100%'):
    lab = f'<label for="{lid}" style="font-size: 13px; font-weight: 600">{label}</label>' if label else ''
    return (f'<div style="display: flex; flex-direction: column; gap: 6px; width: {w}">{lab}'
            f'<button id="{lid}" class="field" aria-haspopup="listbox" {"" if label else f"aria-label={chr(34)}{value}{chr(34)}"} style="height: 40px; padding: 0 10px 0 12px; display: flex; align-items: center; gap: 8px; font-size: 14px; text-align: left"><span style="flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{value}</span>{ic("down", 16, t["text2"])}</button></div>')


def proj_chip(t, name):
    c = PROJ.get(name, t['brand'])
    return (f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 8px; border-radius: 6px; background: {t["hover"]}; font-size: 12px; font-weight: 600; color: {t["text2"]}; white-space: nowrap">'
            f'<span style="width: 8px; height: 8px; border-radius: 3px; background: {c}"></span>{name}</span>')


def label_chip(t, name):
    m = {'frontend': 'info', 'copy': 'warning', 'bug': 'danger', 'design': 'brand', 'billing': 'success', 'mobile': 'neutral', 'gtm': 'brand', 'legal': 'neutral'}
    return pill(t, name, m.get(name, 'neutral'), 11)


def prio(t, p, show=True):
    pc = {'Urgent': t['danger'], 'High': t['danger'], 'Medium': t['warning'], 'Low': t['muted']}[p]
    return f'<span title="{p} priority" style="display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 600; color: {pc}; white-space: nowrap">{ic("flag", 13, pc, 2)}{p if show else ""}</span>'


def status_pill(t, s):
    m = {'To do': 'neutral', 'In progress': 'info', 'In review': 'warning', 'Done': 'success', 'Blocked': 'danger', 'Sent back': 'danger'}
    return pill(t, s, m[s])


def due_chip(t, s, kind='neutral'):
    return pill(t, ic('calendar', 12, 'currentColor', 2) + s, kind)


def table(t, headers, rows, widths=None, dense=False):
    widths = widths or [''] * len(headers)
    th = ''.join(f'<th scope="col" style="text-align: left; padding: 10px 14px; font-size: 12px; font-weight: 700; color: {t["text2"]}; letter-spacing: .02em; border-bottom: 1px solid {t["border"]}; white-space: nowrap; {("width: " + w) if w else ""}">{x}</th>' for x, w in zip(headers, widths))
    pad = '8px 14px' if dense else '12px 14px'
    tr = ''.join('<tr>' + ''.join(f'<td style="padding: {pad}; border-bottom: 1px solid {t["border"]}; font-size: 13px; vertical-align: middle">{c}</td>' for c in r) + '</tr>' for r in rows)
    return (f'<div style="overflow-x: auto"><table style="width: 100%; border-collapse: collapse; min-width: 640px"><thead><tr>{th}</tr></thead><tbody>{tr}</tbody></table></div>')


def person(t, key, size=28, sub_=None, presence=None):
    s = f'<span style="font-size: 12px; color: {t["text2"]}">{sub_}</span>' if sub_ else ''
    return (f'<span style="display: inline-flex; align-items: center; gap: 10px">{avatar(t, key, size, presence)}'
            f'<span style="display: flex; flex-direction: column"><span style="font-size: 13px; font-weight: 600; color: {t["text"]}; white-space: nowrap">{PEOPLE[key][0]}</span>{s}</span></span>')


def overlay(inner, align='center', pad='40px', dim='rgba(20,24,36,.40)'):
    j = {'center': 'align-items: center; justify-content: center', 'right': 'align-items: stretch; justify-content: flex-end',
         'top': 'align-items: flex-start; justify-content: center'}[align]
    return f'<div style="position: absolute; inset: 0; background: {dim}; display: flex; {j}; padding: {pad}">{inner}</div>'


def modal(t, title, body, foot, w=520, subt=''):
    return (f'<div role="dialog" aria-modal="true" aria-label="{title}" style="width: {w}px; max-width: 100%; border-radius: 18px; background: {t["surface"]}; box-shadow: {t["shadow"]}; overflow: hidden">'
            f'<div style="display: flex; align-items: flex-start; gap: 12px; padding: 20px 20px 0 24px"><div style="flex: 1">{h(t, title, 18)}{sub(t, subt) if subt else ""}</div>{ibtn(t, "x", "Close")}</div>'
            f'<div style="padding: 18px 24px">{body}</div>'
            f'<div style="display: flex; justify-content: flex-end; gap: 8px; padding: 14px 24px 20px; border-top: 1px solid {t["border"]}">{foot}</div></div>')


def kbd(t, k):
    return f'<kbd style="font-family: {FONT}; font-size: 11px; font-weight: 600; color: {t["text2"]}; padding: 2px 6px; border-radius: 6px; border: 1px solid {t["border2"]}; background: {t["surface"]}">{k}</kbd>'


def seg(t, items, active, size=32):
    out = ''.join(f'<button role="tab" aria-selected="{"true" if x == active else "false"}" style="height: {size-6}px; padding: 0 12px; border-radius: 8px; font-size: 13px; font-weight: 600; display: inline-flex; align-items: center; gap: 6px; '
                  + (f'background: {t["surface"]}; color: {t["text"]}; box-shadow: 0 1px 2px rgba(20,24,36,.12), inset 0 0 0 1px {t["border"]}' if x == active else f'color: {t["text2"]}') + f'">{x}</button>' for x in items)
    return f'<div role="tablist" style="display: inline-flex; gap: 2px; padding: 3px; border-radius: 10px; background: {t["hover"]}">{out}</div>'

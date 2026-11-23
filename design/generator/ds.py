from parts import *
from main import conv_list  # noqa

T = LIGHT


def lum(h):
    h = h.lstrip('#')
    r, g, b = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    f = lambda c: c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)


def cr(a, b):
    la, lb = sorted([lum(a), lum(b)], reverse=True)
    return (la + 0.05) / (lb + 0.05)


def H2(s, sub=''):
    return (f'<div style="margin-bottom: 20px"><h2 style="margin: 0; font-size: 22px; line-height: 28px; font-weight: 700; color: {T["text"]}">{s}</h2>'
            + (f'<p style="margin: 4px 0 0; font-size: 14px; color: {T["text2"]}">{sub}</p>' if sub else '') + '</div>')


def card(inner, title=None, span=1, pad=24, bg=None):
    tt = f'<h3 style="margin: 0 0 16px; font-size: 15px; font-weight: 700; color: {T["text"]}">{title}</h3>' if title else ''
    return (f'<section style="grid-column: span {span}; background: {bg or T["surface"]}; border: 1px solid {T["border"]}; border-radius: 16px; padding: {pad}px">{tt}{inner}</section>')


def cap(s, t=T):
    return f'<div style="font-size: 12px; color: {t["muted"]}; margin-top: 8px">{s}</div>'


def header(title, sub):
    return (f'<header style="display: flex; align-items: flex-end; gap: 24px; margin-bottom: 40px">'
            f'<div style="flex: 1">{logo(36, True, T["text"])}'
            f'<h1 style="margin: 24px 0 0; font-size: 28px; line-height: 34px; font-weight: 700; color: {T["text"]}">{title}</h1>'
            f'<p style="margin: 6px 0 0; font-size: 15px; color: {T["text2"]}">{sub}</p></div>'
            f'<div style="display: flex; gap: 8px">{pill(T, "v0.1 · draft", "brand", 12)}{pill(T, "Brand colour is a placeholder", "warning", 12)}</div></header>')


def wrap(title, inner, h):
    body = (f'<div style="width: 1440px; height: {h}px; box-sizing: border-box; padding: 56px 64px; background: {T["bg"]}; font-family: {FONT}; color: {T["text"]}; font-size: 14px; line-height: 20px; overflow: hidden">'
            f'{inner}</div>')
    return page(title, body, state_css(T), '{"$preview":{"width":1440,"height":%d}}' % h)


# ---------------- Foundations ----------------
def swatch(t, name, hexv, on=None):
    note = ''
    if on:
        r = cr(hexv, on)
        ok = 'AA' if r >= 4.5 else ('AA large' if r >= 3 else 'fail')
        note = f' · {r:.1f}:1 {ok}'
    edge = f'box-shadow: inset 0 0 0 1px {t["border2"]}'
    return (f'<div style="display: flex; flex-direction: column; gap: 6px">'
            f'<span style="height: 52px; border-radius: 10px; background: {hexv}; {edge}"></span>'
            f'<span style="font-size: 13px; font-weight: 700; color: {t["text"]}">{name}</span>'
            f'<span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {t["text2"]}; margin-top: -4px">{hexv.upper()}{note}</span></div>')


def theme_tokens(t, label):
    g = lambda items: f'<div style="display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 16px 14px; margin-bottom: 18px">{"".join(items)}</div>'
    base = [swatch(t, 'background', t['bg']), swatch(t, 'surface', t['surface']), swatch(t, 'surface-raised', t['raised']), swatch(t, 'border', t['border']),
            swatch(t, 'text-primary', t['text'], t['surface']), swatch(t, 'text-secondary', t['text2'], t['surface']), swatch(t, 'text-muted', t['muted'], t['bg']), swatch(t, 'brand', t['brand'], '#FFFFFF')]
    sem = [swatch(t, 'success', t['success'], t['successTint']), swatch(t, 'warning', t['warning'], t['warnTint']),
           swatch(t, 'danger', t['danger'], t['dangerTint']), swatch(t, 'info', t['info'], t['infoTint']),
           swatch(t, 'brand-tint', t['tint']), swatch(t, 'brand-text', t['brandText'], t['tint']), swatch(t, 'hover', t['hover']), swatch(t, 'border-strong', t['border2'])]
    return (f'<section style="flex: 1; min-width: 0; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; padding: 24px">'
            f'<h3 style="margin: 0 0 18px; font-size: 15px; font-weight: 700; color: {t["text"]}">{label}</h3>'
            f'{g(base)}{g(sem)}'
            f'<div style="font-size: 12px; color: {t["muted"]}">Contrast shown against surface (text), page background (muted), white (brand) and each semantic tint.</div></section>')


def foundations():
    scale = [('50', '#F5F5FF'), ('100', '#EEF0FF'), ('200', '#DCDCFE'), ('300', '#BEBAFB'), ('400', '#9A92F6'),
             ('500', '#7468F2'), ('600', '#5B4FE9'), ('700', '#4A3FD6'), ('800', '#3B32AD'), ('900', '#2F2A86')]
    sc = ''.join(
        f'<div style="flex: 1; display: flex; flex-direction: column; gap: 6px"><span style="height: 64px; border-radius: 10px; background: {h}; '
        f'{"box-shadow: 0 0 0 2px " + T["surface"] + ", 0 0 0 4px " + T["brand"] if s == "600" else ""}"></span>'
        f'<span style="font-size: 13px; font-weight: 700">brand-{s}{" · base" if s == "600" else ""}{" · hover" if s == "700" else ""}</span>'
        f'<span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {T["text2"]}; margin-top: -4px">{h}</span></div>' for s, h in scale)
    pres = ''.join(
        f'<div style="display: flex; align-items: center; gap: 10px"><span style="width: 12px; height: 12px; border-radius: 50%; background: {c}"></span>'
        f'<span style="font-size: 13px; font-weight: 600">{n}</span><span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {T["text2"]}">{c}</span></div>'
        for n, c in [('Online', LIGHT['online']), ('Away', LIGHT['away']), ('Busy / DND', LIGHT['busy']), ('Offline', LIGHT['offline'])])

    types = [('Display', 28, 34, 700, 'Plan, chat and ship together'), ('H1', 22, 28, 700, 'Product launch'),
             ('H2', 18, 24, 700, '#product-launch'), ('H3', 15, 20, 700, 'Open tasks'),
             ('Body', 14, 20, 400, 'Moving the GST note above the CTA.'), ('Small', 13, 18, 400, 'Launch on Mon, 30 Nov'),
             ('Caption', 12, 16, 500, '10:24 AM · edited')]
    ty = ''.join(
        f'<div style="display: flex; align-items: baseline; gap: 20px; padding: 12px 0; border-top: 1px solid {T["border"]}">'
        f'<span style="width: 72px; flex: 0 0 72px; font-size: 12px; font-weight: 700; color: {T["text2"]}">{n}</span>'
        f'<span style="flex: 1; font-size: {s}px; line-height: {lh}px; font-weight: {w}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{ex}</span>'
        f'<span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {T["text2"]}">{s}/{lh} · {w}</span></div>' for n, s, lh, w, ex in types)
    ty += (f'<div style="display: flex; align-items: baseline; gap: 20px; padding: 12px 0; border-top: 1px solid {T["border"]}">'
           f'<span style="width: 72px; font-size: 12px; font-weight: 700; color: {T["text2"]}">Numbers</span>'
           f'<span class="tnum" style="flex: 1; font-size: 14px">09:41 · 10:24 · 11:11 · 128 · 1,024</span>'
           f'<span style="font-family: {MONO}; font-size: 11px; color: {T["text2"]}">tabular-nums</span></div>')

    sp = ''.join(f'<div style="display: flex; align-items: center; gap: 12px; height: 26px"><span class="tnum" style="width: 64px; font-family: {MONO}; font-size: 11px; color: {T["text2"]}">space-{i}</span>'
                 f'<span style="width: {v}px; height: 12px; border-radius: 3px; background: {T["brand"]}"></span><span class="tnum" style="font-size: 12px; color: {T["text2"]}">{v}px</span></div>'
                 for i, v in [(1, 4), (2, 8), (3, 12), (4, 16), (5, 20), (6, 24), (8, 32), (10, 40), (12, 48)])
    rad = ''.join(f'<div style="display: flex; flex-direction: column; align-items: center; gap: 6px"><span style="width: 56px; height: 56px; border-radius: {r}; background: {T["tint"]}; box-shadow: inset 0 0 0 1px {T["border2"]}"></span>'
                  f'<span style="font-size: 12px; font-weight: 600">{n}</span><span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {T["text2"]}; margin-top: -4px">{r}</span></div>'
                  for n, r in [('xs', '6px'), ('sm', '8px'), ('md', '10px'), ('lg', '12px'), ('xl', '16px'), ('pill', '999px')])
    elev = (f'<div style="display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px">'
            f'<div style="height: 84px; border-radius: 12px; background: {T["surface"]}; border: 1px solid {T["border"]}; padding: 12px; font-size: 12px"><strong>Flat</strong><br><span style="color: {T["text2"]}">Panels, cards, bubbles: hairline border, no shadow</span></div>'
            f'<div style="height: 84px; border-radius: 12px; background: {T["surface"]}; box-shadow: {T["shadow"]}; padding: 12px; font-size: 12px"><strong>Overlay</strong><br><span style="color: {T["text2"]}">Menus, popovers, modals, toasts only</span></div></div>')

    # density comparison
    def dens(compact):
        rh = 30 if compact else 34
        dmh = 6 if compact else 10
        avs = 24 if compact else 32
        rows = ''
        for key, prev, tm, unread, pres in [('ananya', 'Updated the comparison table', '10:18', '1', 'online'),
                                            ('ravi', 'On it — draft by EOD', '10:31', '2', 'online'),
                                            ('karan', 'Thanks, merged!', 'Yest.', None, 'away')]:
            nm = PEOPLE[key][0]
            if compact:
                rows += (f'<div class="row" style="gap: 8px; padding: {dmh//2+2}px 8px">{avatar(T, key, avs, pres)}<span style="flex: 1; font-size: 13px; font-weight: {700 if unread else 500}">{nm}</span>'
                         + (count(T, unread) if unread else f'<span class="tnum" style="font-size: 11px; color: {T["muted"]}">{tm}</span>') + '</div>')
            else:
                rows += (f'<div class="row" style="gap: 10px; padding: {dmh//2+2}px 8px">{avatar(T, key, avs, pres)}<span style="flex: 1; min-width: 0; display: flex; flex-direction: column">'
                         f'<span style="display: flex"><span style="flex: 1; font-size: 14px; font-weight: {700 if unread else 600}">{nm}</span><span class="tnum" style="font-size: 11px; color: {T["muted"]}">{tm}</span></span>'
                         f'<span style="display: flex; gap: 6px"><span style="flex: 1; font-size: 13px; color: {T["text2"]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">{prev}</span>{count(T, unread) if unread else ""}</span></span></div>')
        ch = ''.join(f'<div class="row" style="gap: 8px; height: {rh}px; padding: 0 8px">{ic("hash", 15, T["muted"])}<span style="font-size: {13 if compact else 14}px; font-weight: 500; color: {T["text2"]}">{c}</span></div>' for c in ['general', 'frontend'])
        msg_pad = 2 if compact else 6
        msgs = (f'<div style="margin-top: 12px; padding: 12px; border-radius: 12px; background: {T["well"]}; border: 1px solid {T["border"]}">'
                + (f'<div style="display: flex; gap: 8px; align-items: baseline; padding: {msg_pad}px 0"><span class="tnum" style="font-size: 11px; color: {T["muted"]}; width: 52px">10:18</span><strong style="font-size: 13px">Ananya</strong><span style="font-size: 13px">Updated the table.</span></div>'
                   f'<div style="display: flex; gap: 8px; align-items: baseline; padding: {msg_pad}px 0"><span class="tnum" style="font-size: 11px; color: {T["muted"]}; width: 52px">10:24</span><strong style="font-size: 13px">Amit</strong><span style="font-size: 13px">Looks great, thanks!</span></div>'
                   if compact else
                   incoming(T, 'ananya', '10:18 AM', [bubble_in(T, 'Updated the comparison table.')]))
                + '</div>')
        title = 'Compact' if compact else 'Comfortable (default)'
        spec = 'Rows 30px · avatars 24 · single-line DMs · inline timestamps' if compact else 'Rows 34px · avatars 32 · two-line DMs · bubble messages'
        return (f'<div style="flex: 1; min-width: 0; background: {T["surface"]}; border: 1px solid {T["border"]}; border-radius: 16px; padding: 20px">'
                f'<div style="display: flex; align-items: baseline; margin-bottom: 12px"><h3 style="margin: 0; flex: 1; font-size: 15px; font-weight: 700">{title}</h3><span style="font-size: 12px; color: {T["text2"]}">{spec}</span></div>'
                f'{ch}{rows}{msgs}</div>')

    inner = (header('Design system · Foundations', 'Colour, type, spacing and density for Connect. Light and dark are designed together; every text token passes WCAG AA (4.5:1).')
             + H2('Colour', 'Semantic tokens — components never use raw hex.')
             + f'<div style="display: flex; gap: 20px; margin-bottom: 20px">{theme_tokens(LIGHT, "Light theme")}{theme_tokens(DARK, "Dark theme")}</div>'
             + f'<div style="display: flex; gap: 20px; margin-bottom: 48px">'
             + card(f'<div style="display: flex; gap: 10px">{sc}</div>', 'Brand scale (placeholder indigo)').replace('grid-column: span 1;', 'flex: 1;')
             + card(f'<div style="display: flex; flex-direction: column; gap: 14px">{pres}</div>', 'Presence').replace('grid-column: span 1;', 'flex: 0 0 260px;')
             + '</div>'
             + f'<div style="display: flex; gap: 20px; margin-bottom: 48px">'
             + f'<div style="flex: 1.3; min-width: 0">{H2("Typography", "Plus Jakarta Sans · JetBrains Mono for IDs and code")}{card(ty, pad=24)}</div>'
             + f'<div style="flex: 1; min-width: 0">{H2("Spacing, radius, elevation", "4px grid · hairlines over shadows")}'
             + f'<div style="display: flex; flex-direction: column; gap: 20px">{card(sp, pad=20)}{card(f"<div style=\"display: flex; justify-content: space-between\">{rad}</div>", pad=20)}{card(elev, pad=20)}</div></div></div>'
             + H2('Density', 'Same components, two spacings. Users switch in Settings › Appearance.')
             + f'<div style="display: flex; gap: 20px">{dens(False)}{dens(True)}</div>')
    return wrap('Connect · Foundations', inner, 2140)


# ---------------- Components ----------------
def components():
    t = T
    def b(cls, label, size='md', icon=None, extra='', ic_col=None):
        h, fs, px = (36, 14, 16) if size == 'md' else (30, 13, 12)
        icn = ic(icon, 16 if size == 'md' else 14, ic_col or 'currentColor', 2) if icon else ''
        return f'<button class="{cls}" style="height: {h}px; padding: 0 {px}px; font-size: {fs}px{extra}">{icn}{label}</button>'
    rowf = lambda label, items: (f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 14px"><span style="width: 92px; font-size: 12px; font-weight: 600; color: {t["text2"]}">{label}</span>'
                                  f'<div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap">{items}</div></div>')
    buttons = (
        rowf('Medium', b('btn-p', 'Create task', icon='plus', ic_col='#FFFFFF') + b('btn-s', 'Add people', icon='userplus') + b('btn-g', 'Cancel') + b('btn-d', 'Delete channel'))
        + rowf('Small', b('btn-p', 'Send', 'sm', 'send', ic_col='#FFFFFF') + b('btn-s', 'Open', 'sm') + b('btn-g', 'Skip', 'sm') + b('btn-d', 'Remove', 'sm'))
        + rowf('States', b('btn-p', 'Default') + b('btn-p', 'Hover', extra=f'; background: {t["brandHover"]}')
               + b('btn-p', 'Focus', extra=f'; box-shadow: 0 0 0 2px {t["surface"]}, 0 0 0 4px {t["brand"]}')
               + b('btn-p', 'Disabled', extra=f'; opacity: .45; cursor: not-allowed')
               + b('btn-s', 'Loading', icon='loader'))
        + cap('Primary is reserved for the one main action per view. Hover darkens to brand-700; focus uses a 2px ring offset by 2px.'))
    ibs = ''.join(f'<button class="ib{" ib-on" if on else ""}" aria-label="{l}" style="width: 36px; height: 36px; {st}">{ic(i, 18)}</button>'
                  for i, l, on, st in [('search', 'Search', False, ''), ('pin', 'Pin', False, f'background: {t["hover"]}; color: {t["text"]}'),
                                       ('panel', 'Details', True, ''), ('more', 'More', False, f'box-shadow: 0 0 0 2px {t["brand"]}')])
    tooltip = (f'<div style="position: relative; display: inline-flex; flex-direction: column; align-items: center; margin-top: 18px">'
               f'<span role="tooltip" style="padding: 6px 10px; border-radius: 8px; background: #141824; color: #FFFFFF; font-size: 12px; font-weight: 600; white-space: nowrap">Search in channel <span style="opacity: .7; margin-left: 6px">⌘F</span></span>'
               f'<span aria-hidden="true" style="width: 8px; height: 8px; background: #141824; transform: rotate(45deg); margin-top: -4px"></span>'
               f'<button class="ib" aria-label="Search in channel" style="width: 36px; height: 36px; margin-top: 6px">{ic("search", 18)}</button></div>')
    iconbtns = (f'<div style="display: flex; gap: 8px">{ibs}</div>' + cap('Default · hover · selected · focus. 36px target, 18px icon, 1.6px stroke.') + tooltip)

    def field(lid, label, val='', ph='', state='', helper=''):
        bc = {'focus': t['brand'], 'error': t['danger']}.get(state, t['border2'])
        sh = f'box-shadow: 0 0 0 3px {t["tint"] if state=="focus" else t["dangerTint"]};' if state else ''
        hc = t['danger'] if state == 'error' else t['muted']
        return (f'<div style="display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px"><label for="{lid}" style="font-size: 13px; font-weight: 600">{label}</label>'
                f'<input id="{lid}" class="field" value="{val}" placeholder="{ph}" style="height: 38px; padding: 0 12px; font-size: 14px; border-color: {bc}; {sh}">'
                + (f'<span style="font-size: 12px; color: {hc}">{helper}</span>' if helper else '') + '</div>')
    inputs = (field('f1', 'Channel name', '', 'e.g. product-launch', '', 'Lowercase, no spaces.')
              + field('f2', 'Topic', 'Launch on Mon, 30 Nov', '', 'focus')
              + field('f3', 'Email', 'ravi@jdfusion', '', 'error', 'Enter a valid work email.')
              + f'<div style="display: flex; flex-direction: column; gap: 6px"><label for="sel1" style="font-size: 13px; font-weight: 600">Department</label>'
                f'<button id="sel1" class="field" aria-haspopup="listbox" style="height: 38px; padding: 0 10px 0 12px; display: flex; align-items: center; font-size: 14px; text-align: left"><span style="flex: 1">Product · Frontend</span>{ic("down", 16, t["text2"])}</button></div>')

    def check(on, label):
        box = (f'<span aria-hidden="true" style="width: 18px; height: 18px; border-radius: 5px; display: inline-flex; align-items: center; justify-content: center; '
               + (f'background: {t["brand"]}">{ic("check", 13, "#FFFFFF", 3)}' if on else f'box-shadow: inset 0 0 0 1.5px {t["border2"]}">') + '</span>')
        return f'<label style="display: flex; align-items: center; gap: 10px; font-size: 14px; margin-bottom: 10px"><input type="checkbox" class="sr"{" checked" if on else ""}>{box}{label}</label>'

    def toggle(on, label):
        return (f'<label style="display: flex; align-items: center; gap: 12px; font-size: 14px; margin-bottom: 10px"><input type="checkbox" role="switch" class="sr"{" checked" if on else ""}>'
                f'<span aria-hidden="true" style="width: 36px; height: 20px; border-radius: 999px; padding: 2px; background: {t["brand"] if on else t["border2"]}; display: flex; justify-content: {"flex-end" if on else "flex-start"}">'
                f'<span style="width: 16px; height: 16px; border-radius: 50%; background: #FFFFFF; box-shadow: 0 1px 2px rgba(0,0,0,.2)"></span></span>{label}</label>')
    search = (f'<label class="sr" for="cs1">Search</label><div style="position: relative; display: flex; align-items: center; margin-bottom: 18px">'
              f'<span style="position: absolute; left: 11px; color: {t["muted"]}; display: flex">{ic("search", 16)}</span>'
              f'<input id="cs1" class="field" placeholder="Search or jump to…" style="width: 100%; height: 38px; padding: 0 52px 0 34px; font-size: 13px; background: {t["well"]}">'
              f'<kbd style="position: absolute; right: 8px; font-family: {FONT}; font-size: 11px; font-weight: 600; color: {t["text2"]}; padding: 2px 6px; border-radius: 6px; border: 1px solid {t["border2"]}; background: {t["surface"]}">⌘K</kbd></div>')
    controls = search + check(True, 'Also send to channel') + check(False, 'Notify @here') + toggle(True, 'Daily digest') + toggle(False, 'Pause notifications')

    tabs = ''.join(
        f'<button class="tab{" tab-on" if on else ""}" role="tab" aria-selected="{"true" if on else "false"}" style="height: 38px; font-size: 13px">{lab}'
        + (f'<span class="tnum" style="font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: {t["hover"]}; color: {t["text2"]}">{n}</span>' if n else '') + '</button>'
        for lab, n, on in [('Messages', '', True), ('Tasks', '12', False), ('Files', '', False), ('Pins', '3', False)])
    chips = ''.join(f'<button class="chip{" chip-on" if on else ""}" style="height: 28px; padding: 0 11px; font-size: 12px">{l}</button>' for l, on in [('All', True), ('Unread', False), ('Mentions', False)])
    badges = (f'<div role="tablist" style="display: flex; gap: 22px; border-bottom: 1px solid {t["border"]}; margin-bottom: 18px">{tabs}</div>'
              f'<div style="display: flex; gap: 6px; margin-bottom: 18px">{chips}</div>'
              f'<div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap">{count(t, "3")}{count(t, "12")}{count(t, "99+")}{pill(t, "5", "red", 11)}{pill(t, "2", "brand", 11)}'
              f'<span style="display: inline-flex; align-items: center; gap: 6px; font-size: 13px"><span style="width: 8px; height: 8px; border-radius: 50%; background: {t["brand"]}"></span>New</span>'
              f'{pill(t, "New", "solid", 11)}</div>' + cap('Count pills: brand for mentions, red for urgent/rail, tint for secondary counts.'))

    avs = ''.join(f'<div style="display: flex; flex-direction: column; align-items: center; gap: 6px">{avatar(t, k, s, p)}<span class="tnum" style="font-size: 11px; color: {t["text2"]}">{s}</span></div>'
                  for k, s, p in [('ravi', 20, None), ('priya', 24, 'online'), ('ananya', 32, 'away'), ('karan', 40, 'busy'), ('meera', 64, 'offline')])
    statuses = ''.join(
        f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 10px; border-radius: 999px; background: {bg}; color: {fg}; font-size: 12px; font-weight: 700">'
        f'<span style="width: 7px; height: 7px; border-radius: 50%; background: {dot}"></span>{n}</span>'
        for n, bg, fg, dot in [('Available', t['successTint'], t['success'], t['online']), ('Away', t['warnTint'], t['warning'], t['away']),
                               ('Busy', t['dangerTint'], t['danger'], t['busy']), ('Do not disturb', t['dangerTint'], t['danger'], t['busy']),
                               ('Invisible', t['hover'], t['text2'], t['offline'])])
    avatars = (f'<div style="display: flex; align-items: flex-end; gap: 18px; margin-bottom: 18px">{avs}</div>'
               f'<div style="display: flex; align-items: center; gap: 12px; margin-bottom: 18px">{stack(t, ["priya", "ravi", "ananya", "karan"], 28)}'
               f'<span class="tnum" style="font-size: 13px; font-weight: 600; color: {t["text2"]}">+8</span></div>'
               f'<div style="display: flex; flex-wrap: wrap; gap: 8px">{statuses}</div>')

    def mi(icon_html, label, right='', on=False):
        return (f'<button role="menuitem" class="row" style="gap: 10px; height: 34px; padding: 0 10px; font-size: 14px; {"background: " + t["hover"] if on else ""}">'
                f'{icon_html}<span style="flex: 1">{label}</span>{right}</button>')
    dot = lambda c: f'<span style="width: 10px; height: 10px; border-radius: 50%; background: {c}; margin: 0 3px"></span>'
    chk = ic('check', 16, t['brandText'], 2)
    menu = (f'<div role="menu" aria-label="Set status" style="width: 280px; padding: 6px; border-radius: 14px; background: {t["surface"]}; border: 1px solid {t["border"]}; box-shadow: {t["shadow"]}">'
            f'<div style="display: flex; align-items: center; gap: 10px; padding: 10px">{avatar(t, "amit", 36, "online")}<span style="display: flex; flex-direction: column"><strong style="font-size: 14px">Amit Srivastav</strong><span style="font-size: 12px; color: {t["text2"]}">Business Head</span></span></div>'
            f'<button class="field" style="width: calc(100% - 12px); margin: 0 6px 6px; height: 36px; display: flex; align-items: center; gap: 8px; padding: 0 10px; font-size: 13px; color: {t["muted"]}">{ic("smile", 16)}Set a custom status</button>'
            f'<div style="height: 1px; background: {t["border"]}; margin: 4px 0"></div>'
            + mi(dot(t['online']), 'Available', chk) + mi(dot(t['busy']), 'Busy') + mi(dot(t['away']), 'Away', on=True)
            + mi(ic('moon', 16, t['busy']), 'Do not disturb', f'<span style="font-size: 12px; color: {t["muted"]}">Until 9 AM</span>')
            + mi(dot(t['offline']), 'Invisible')
            + f'<div style="height: 1px; background: {t["border"]}; margin: 4px 0"></div>'
            + mi(ic('pause', 16, t['text2']), 'Pause notifications', ic('right', 15, t['muted']))
            + '</div>')

    modal = (f'<div style="position: relative; height: 330px; border-radius: 12px; background: rgba(20,24,36,.42); display: flex; align-items: center; justify-content: center; padding: 20px">'
             f'<div role="dialog" aria-modal="true" aria-labelledby="mt1" style="width: 100%; max-width: 360px; border-radius: 16px; background: {t["surface"]}; box-shadow: {t["shadow"]}; padding: 20px">'
             f'<div style="display: flex; align-items: center; margin-bottom: 4px"><h4 id="mt1" style="margin: 0; flex: 1; font-size: 18px; font-weight: 700">Add people</h4><button class="ib" aria-label="Close" style="width: 30px; height: 30px">{ic("x", 16)}</button></div>'
             f'<p style="margin: 0 0 14px; font-size: 13px; color: {t["text2"]}">to #product-launch</p>'
             f'<div class="field" style="min-height: 40px; padding: 6px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; border-color: {t["brand"]}; box-shadow: 0 0 0 3px {t["tint"]}">'
             f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 6px 0 3px; border-radius: 999px; background: {t["tint"]}; font-size: 12px; font-weight: 600; color: {t["brandText"]}">{avatar(t, "neha", 20)}Neha Gupta{ic("x", 12)}</span>'
             f'<span style="font-size: 13px; color: {t["muted"]}">Add more…</span></div>'
             f'<div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 20px"><button class="btn-g" style="height: 36px; padding: 0 14px">Cancel</button><button class="btn-p" style="height: 36px; padding: 0 16px">Add 1 person</button></div></div></div>')

    toast = (f'<div role="status" style="display: flex; align-items: center; gap: 12px; padding: 12px 12px 12px 14px; border-radius: 12px; background: #141824; color: #FFFFFF; box-shadow: {t["shadow"]}; margin-bottom: 18px">'
             f'{ic("circlecheck", 18, "#4ADE80", 2)}<span style="flex: 1; font-size: 14px">Task <strong>CX-142</strong> created</span>'
             f'<button style="font-size: 13px; font-weight: 700; color: #C7C2FF; padding: 4px 8px">Undo</button><button aria-label="Dismiss" style="color: #A9B0C0; display: flex">{ic("x", 16)}</button></div>')
    drawer = (f'<div style="height: 200px; border-radius: 12px; background: {t["bg"]}; border: 1px solid {t["border"]}; position: relative; overflow: hidden">'
              f'<div style="position: absolute; inset: 0; background: rgba(20,24,36,.25)"></div>'
              f'<div role="dialog" aria-label="Task drawer" style="position: absolute; top: 0; right: 0; bottom: 0; width: 62%; background: {t["surface"]}; border-left: 1px solid {t["border"]}; box-shadow: {t["shadow"]}; padding: 14px">'
              f'<div style="display: flex; align-items: center; gap: 8px"><span class="tnum" style="font-family: {MONO}; font-size: 11px; color: {t["muted"]}">CX-142</span><span style="flex: 1"></span><button class="ib" aria-label="Close drawer" style="width: 26px; height: 26px">{ic("x", 14)}</button></div>'
              f'<div style="font-size: 15px; font-weight: 700; margin: 6px 0 10px">Finalise pricing page copy</div>'
              + ''.join(f'<div style="display: flex; font-size: 12px; padding: 4px 0"><span style="width: 70px; color: {t["text2"]}">{k}</span><span style="font-weight: 600">{v}</span></div>' for k, v in [('Assignee', 'Ravi Kumar'), ('Due', 'Fri, 27 Nov'), ('Priority', 'High')])
              + '</div></div>' + cap('Side drawer: 520px on desktop, slides over content, Esc closes.'))

    empty = (f'<div style="display: flex; flex-direction: column; align-items: center; text-align: center; padding: 20px 10px; border-radius: 12px; background: {t["well"]}; border: 1px dashed {t["border2"]}; margin-bottom: 18px">'
             f'<span style="width: 48px; height: 48px; border-radius: 14px; background: {t["tint"]}; color: {t["brandText"]}; display: flex; align-items: center; justify-content: center">{ic("inbox", 22, t["brandText"])}</span>'
             f'<strong style="font-size: 15px; margin-top: 12px">No files yet</strong><span style="font-size: 13px; color: {t["text2"]}; margin-top: 4px; max-width: 260px">Files shared in #product-launch show up here.</span>'
             f'<button class="btn-s" style="height: 32px; padding: 0 12px; font-size: 13px; margin-top: 12px">{ic("plus", 14)}Upload a file</button></div>')
    sk = lambda w, h=10: f'<span class="sk" style="display: block; width: {w}; height: {h}px; border-radius: 6px; background: {t["hover"]}"></span>'
    skel = ''.join(f'<div aria-hidden="true" style="display: flex; gap: 12px; margin-bottom: 14px"><span class="sk" style="width: 36px; height: 36px; border-radius: 50%; background: {t["hover"]}; flex: 0 0 36px"></span>'
                   f'<span style="flex: 1; display: flex; flex-direction: column; gap: 8px; padding-top: 4px">{sk("30%")}{sk(w2)}</span></div>' for w2 in ['86%', '64%'])
    dividers = date_divider(t, 'Yesterday') + new_divider(t) + system_msg(t, '<strong style="font-weight: 600">Priya</strong> added <strong style="font-weight: 600">Ravi</strong> to #design', '7:10 PM')

    inner = (header('Design system · Components', 'Core UI building blocks. Every interactive element has hover and focus-visible states.')
             + f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 20px; align-items: start">'
             + card(buttons, 'Buttons', span=2) + card(iconbtns, 'Icon buttons & tooltip')
             + card(inputs, 'Inputs & select') + card(controls, 'Search, checkbox, toggle') + card(badges, 'Tabs, filter chips, badges')
             + card(avatars, 'Avatars, groups, status chips') + card(f'<div style="display: flex; justify-content: center">{menu}</div>', 'Dropdown menu · status') + card(modal, 'Modal')
             + card(toast + drawer, 'Toast & side drawer') + card(empty + skel, 'Empty state & skeleton') + card(dividers, 'Dividers & system line')
             + '</div>')
    return wrap('Connect · Components', inner, 1820)


# ---------------- Message components ----------------
def messages_board():
    t = T
    lab = lambda s: f'<div style="font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}; margin: 22px 0 8px">{s}</div>'
    left = (
        lab('Incoming · first in group')
        + incoming(t, 'priya', '6:42 PM', [bubble_in(t, 'Quick status: the pricing page copy is the last blocker.')], 'online')
        + lab('Grouped follow-ups · edited')
        + incoming(t, 'priya', '', [bubble_in(t, 'Latest draft is attached.'), bubble_in(t, f'Feedback by tomorrow EOD please. <span style="font-size: 12px; color: {t["muted"]}">(edited)</span>')], first=False)
        + lab('Reactions · thread summary')
        + incoming(t, 'ravi', '7:05 PM', [bubble_in(t, f'Can we move the GST note above the CTA, {mention(t, "Amit")}?')],
                   after=reactions(t, [('👍', 4, True), ('🎉', 2, False), ('👀', 1, False)]) + thread_summary(t, ['ananya', 'karan', 'priya'], 4, '2h ago'))
        + lab('Code block')
        + incoming(t, 'arjun', '11:02 AM', [bubble_in(t, 'Price formatter for INR:<div style="margin-top: 8px">' + code_block(t,
            f'<span style="color: {t["brandText"]}">const</span> fmt = <span style="color: {t["brandText"]}">new</span> Intl.NumberFormat(<span style="color: {t["success"]}">\'en-IN\'</span>, {{\n  style: <span style="color: {t["success"]}">\'currency\'</span>, currency: <span style="color: {t["success"]}">\'INR\'</span>\n}});\nfmt.format(149); <span style="color: {t["muted"]}">// ₹149.00</span>') + '</div>')])
        + lab('Quoted reply (incoming)')
        + incoming(t, 'ananya', '11:10 AM', [bubble_in(t, quote(t, 'Arjun Nair', 'Price formatter for INR: const fmt = new Intl.NumberFormat…', on_brand=False) + 'Using this in the comparison table now.')])
        + lab('System message')
        + system_msg(t, '<strong style="font-weight: 600">Priya Sharma</strong> added <strong style="font-weight: 600">Ravi Kumar</strong> to #design', '7:10 PM')
        + lab('Typing indicator')
        + typing(t, '<strong style="font-weight: 600">Ananya</strong> and <strong style="font-weight: 600">Ravi</strong> are typing…')
    )
    right = (
        lab('Link preview')
        + link_preview(t, 'jdconnect.in', 'Showing GST-inclusive prices clearly', 'Why Indian buyers expect the tax line before the checkout button.')
        + lab('Image attachment')
        + image_attach(t, 'pricing-page-v3.png', '1.2 MB')
        + lab('File attachment')
        + file_attach(t, 'pricing-table-mobile.pdf', 'PDF · 840 KB')
        + lab('Outgoing · delivery ticks only on my latest message')
        + outgoing(t, '10:20 AM', ['Older message — time shows on hover only.'], status=None, show_time=False)
        + outgoing(t, '10:24 AM', [quote(t, 'Ravi Kumar', 'Can we move the GST note above the CTA?') + '<div>Agreed — moving it. Ravi, can you update by Thursday?</div>'], status='read')
        + f'<div style="display: flex; justify-content: flex-end; gap: 18px; margin-top: 8px; font-size: 12px; color: {t["muted"]}">'
          f'<span style="display: inline-flex; align-items: center; gap: 4px">{ic("clock", 13, t["muted"], 2)}Sending…</span>'
          f'<span style="display: inline-flex; align-items: center; gap: 4px">{ic("check", 14, t["muted"], 2)}Sent</span>'
          f'<span style="display: inline-flex; align-items: center; gap: 4px; color: {t["brandText"]}">{ic("checks", 14, t["brandText"], 2)}Read</span></div>'
    )
    tasks = (
        task_card(t, 'CX-155', 'Write launch announcement email', 'priya', 'Due 1 Dec', 'normal', 'Medium', 'todo', ['Start', 'Open'], w=560)
        + '<div style="height: 12px"></div>'
        + task_card(t, 'CX-142', 'Finalise pricing page copy', 'ravi', 'Due Fri', 'soon', 'High', 'progress', ['Mark done', 'Open'], w=560)
        + '<div style="height: 12px"></div>'
        + task_card(t, 'CX-138', 'Fix mobile nav overflow', 'ravi', 'Overdue · 2 days', 'overdue', 'Urgent', 'review', ['Mark done', 'Open'], w=560)
        + '<div style="height: 12px"></div>'
        + task_card(t, 'CX-131', 'Set up Razorpay test keys', 'karan', 'Done 20 Nov', 'done', 'Low', 'done', ['Reopen', 'Open'], w=560)
    )
    col = lambda inner, title: (f'<section style="flex: 1; min-width: 0; background: {t["well"]}; border: 1px solid {t["border"]}; border-radius: 16px; padding: 4px 28px 28px">'
                                f'<h3 style="margin: 20px 0 0; font-size: 15px; font-weight: 700">{title}</h3>{inner}</section>')
    tc = (f'<section style="background: {t["well"]}; border: 1px solid {t["border"]}; border-radius: 16px; padding: 24px 28px 28px; margin-top: 20px; display: flex; gap: 40px">'
          f'<div style="flex: 0 0 300px"><h3 style="margin: 0 0 8px; font-size: 15px; font-weight: 700">Task card</h3>'
          f'<p style="margin: 0; font-size: 13px; line-height: 20px; color: {t["text2"]}">Posted into chat when a task is created or shared. The left bar and status pill share one colour; due chip turns amber within 48h and red when overdue. Quick actions change with status: Start → Mark done → Reopen.</p>'
          f'<div style="display: flex; flex-direction: column; gap: 8px; margin-top: 16px">'
          + ''.join(f'<span style="display: flex; align-items: center; gap: 8px; font-size: 13px"><span style="width: 4px; height: 16px; border-radius: 2px; background: {t[k]}"></span>{n}</span>'
                    for n, k in [('To do', 'offline'), ('In progress', 'info'), ('In review', 'away'), ('Done', 'online')])
          + f'</div></div><div style="flex: 1">{tasks}</div></section>')
    inner = (header('Design system · Message components', 'Everything that can appear in a conversation, in its default light-theme rendering.')
             + f'<div style="display: flex; gap: 20px">{col(left, "Messages & meta")}{col(right, "Attachments & my messages")}</div>' + tc)
    return wrap('Connect · Message components', inner, 2000)


if __name__ == '__main__':
    import sys
    out = sys.argv[1]
    open(f'{out}/Foundations.dc.html', 'w').write(foundations())
    open(f'{out}/Components.dc.html', 'w').write(components())
    open(f'{out}/Messages.dc.html', 'w').write(messages_board())

import re

LIGHT = dict(
    name='light', bg='#F4F6FA', surface='#FFFFFF', raised='#FFFFFF', well='#F8F9FC',
    hover='#F1F3F8', border='#E6E8EF', border2='#D5D9E3',
    text='#141824', text2='#5A6275', muted='#646B7D',
    brand='#5B4FE9', brandHover='#4A3FD6', tint='#EEF0FF', brandText='#4A3FD6', onBrand='#FFFFFF',
    success='#15803D', successTint='#E6F6EC', warning='#A14A06', warnTint='#FEF1DE',
    danger='#C42B2B', dangerTint='#FDECEC', info='#0E64AD', infoTint='#E6F0FA',
    online='#16A34A', away='#F59E0B', busy='#DC2626', offline='#9CA3AF',
    shadow='0 12px 32px rgba(20,24,36,.10), 0 2px 6px rgba(20,24,36,.06)',
    banner='linear-gradient(120deg,#CFCBFF 0%,#E6CDF6 55%,#FFDCC7 100%)',
    quote='rgba(255,255,255,.16)', code='#F4F6FA',
)
DARK = dict(
    name='dark', bg='#0F1218', surface='#171B23', raised='#1E2330', well='#13161D',
    hover='#20252F', border='#272D39', border2='#353C4B',
    text='#E8EBF2', text2='#B1B7C6', muted='#8E95A7',
    brand='#5B4FE9', brandHover='#6B60F0', tint='#24244C', brandText='#ABA4FF', onBrand='#FFFFFF',
    success='#4ADE80', successTint='#11301E', warning='#FBBF24', warnTint='#33270E',
    danger='#F87171', dangerTint='#3A1A1A', info='#60A5FA', infoTint='#122A45',
    online='#22C55E', away='#F59E0B', busy='#EF4444', offline='#6B7280',
    shadow='0 12px 32px rgba(0,0,0,.45), 0 2px 6px rgba(0,0,0,.3)',
    banner='linear-gradient(120deg,#2C2870 0%,#3D2756 55%,#4C2F25 100%)',
    quote='rgba(255,255,255,.14)', code='#0F1218',
)

AV_LIGHT = {
    'indigo': ('#E0E3FF', '#3730A3'), 'teal': ('#CCF5EE', '#0F5E58'), 'orange': ('#FFE6D1', '#9A3412'),
    'pink': ('#FCE4F1', '#9D174D'), 'green': ('#DBF5E3', '#166534'), 'sky': ('#DDF0FC', '#075985'),
    'violet': ('#EDE4FF', '#5B21B6'), 'amber': ('#FDF0CC', '#854D0E'),
}
AV_DARK = {
    'indigo': ('#2E2F66', '#C7CBFF'), 'teal': ('#10403C', '#99F0E0'), 'orange': ('#4A2A14', '#FDBA74'),
    'pink': ('#4A1D33', '#F9A8D4'), 'green': ('#173D25', '#86EFAC'), 'sky': ('#12334A', '#7DD3FC'),
    'violet': ('#33235A', '#C4B5FD'), 'amber': ('#3F3010', '#FCD34D'),
}

PEOPLE = {
    'priya': ('Priya Sharma', 'PS', 'pink'), 'ravi': ('Ravi Kumar', 'RK', 'teal'),
    'ananya': ('Ananya Iyer', 'AI', 'orange'), 'amit': ('Amit Srivastav', 'AS', 'indigo'),
    'karan': ('Karan Mehta', 'KM', 'green'), 'neha': ('Neha Gupta', 'NG', 'sky'),
    'vikram': ('Vikram Rao', 'VR', 'violet'), 'meera': ('Meera Joshi', 'MJ', 'amber'),
    'sneha': ('Sneha Patel', 'SP', 'sky'), 'arjun': ('Arjun Nair', 'AN', 'green'),
}

ICONS = {
    'home': '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
    'chat': '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    'tasks': '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m9 12 2 2 4-4"/>',
    'bell': '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    'users': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    'apps': '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/>',
    'help': '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
    'settings': '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
    'compose': '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.375 2.625a2.121 2.121 0 1 1 3 3L12 15l-4 1 1-4Z"/>',
    'search': '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    'hash': '<line x1="4" x2="20" y1="9" y2="9"/><line x1="4" x2="20" y1="15" y2="15"/><line x1="10" x2="8" y1="3" y2="21"/><line x1="16" x2="14" y1="3" y2="21"/>',
    'pin': '<line x1="12" x2="12" y1="17" y2="22"/><path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z"/>',
    'userplus': '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" x2="19" y1="8" y2="14"/><line x1="22" x2="16" y1="11" y2="11"/>',
    'panel': '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M15 3v18"/>',
    'bold': '<path d="M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8"/>',
    'italic': '<line x1="19" x2="10" y1="4" y2="4"/><line x1="14" x2="5" y1="20" y2="20"/><line x1="15" x2="9" y1="4" y2="20"/>',
    'strike': '<path d="M16 4H9a3 3 0 0 0-2.83 4"/><path d="M14 12a4 4 0 0 1 0 8H6"/><line x1="4" x2="20" y1="12" y2="12"/>',
    'link': '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    'list': '<line x1="8" x2="21" y1="6" y2="6"/><line x1="8" x2="21" y1="12" y2="12"/><line x1="8" x2="21" y1="18" y2="18"/><line x1="3" x2="3.01" y1="6" y2="6"/><line x1="3" x2="3.01" y1="12" y2="12"/><line x1="3" x2="3.01" y1="18" y2="18"/>',
    'code': '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
    'plus': '<path d="M5 12h14"/><path d="M12 5v14"/>',
    'smile': '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" x2="9.01" y1="9" y2="9"/><line x1="15" x2="15.01" y1="9" y2="9"/>',
    'at': '<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
    'slash': '<rect width="18" height="18" x="3" y="3" rx="2"/><line x1="9" x2="15" y1="15" y2="9"/>',
    'newtask': '<rect x="3" y="5" width="6" height="6" rx="1"/><path d="m3 17 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
    'clock': '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    'send': '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    'down': '<path d="m6 9 6 6 6-6"/>',
    'right': '<path d="m9 18 6-6-6-6"/>',
    'mail': '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    'x': '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    'flag': '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
    'calendar': '<rect width="18" height="18" x="3" y="4" rx="2"/><line x1="16" x2="16" y1="2" y2="6"/><line x1="8" x2="8" y1="2" y2="6"/><line x1="3" x2="21" y1="10" y2="10"/>',
    'download': '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
    'file': '<path d="M14.5 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7.5L14.5 2z"/><polyline points="14 2 14 8 20 8"/><line x1="16" x2="8" y1="13" y2="13"/><line x1="16" x2="8" y1="17" y2="17"/>',
    'more': '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
    'check': '<path d="M20 6 9 17l-5-5"/>',
    'checks': '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
    'play': '<polygon points="6 3 20 12 6 21 6 3"/>',
    'phone': '<rect width="14" height="20" x="5" y="2" rx="2"/><path d="M12 18h.01"/>',
    'building': '<rect width="16" height="20" x="4" y="2" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
    'reply': '<polyline points="15 10 20 15 15 20"/><path d="M4 4v7a4 4 0 0 0 4 4h12"/>',
    'monitor': '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
    'image': '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.1-3.1a2 2 0 0 0-2.8 0L6 21"/>',
    'info': '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    'alert': '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    'circlecheck': '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    'circle': '<circle cx="12" cy="12" r="9"/>',
    'pause': '<circle cx="12" cy="12" r="10"/><line x1="10" x2="10" y1="15" y2="9"/><line x1="14" x2="14" y1="15" y2="9"/>',
    'moon': '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    'star': '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
    'loader': '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
    'inbox': '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    'edit': '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
    'target': '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    'zap': '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    'thread': '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
}


def _close(svg):
    return re.sub(r'<(\w+)([^<>]*?)/>', r'<\1\2></\1>', svg)


def ic(name, size=18, color='currentColor', sw=1.6, fill='none'):
    return (f'<svg aria-hidden="true" width="{size}" height="{size}" viewBox="0 0 24 24" fill="{fill}" '
            f'stroke="{color}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round" '
            f'style="flex: 0 0 auto; display: block">{_close(ICONS[name])}</svg>')


def avatar(t, key, size=32, presence=None, ring=None, square=False):
    name, ini, col = PEOPLE[key]
    pal = AV_DARK if t['name'] == 'dark' else AV_LIGHT
    bg, fg = pal[col]
    fs = max(9, round(size * 0.38))
    rad = f'{round(size*0.3)}px' if square else '50%'
    ring = ring or t['surface']
    dot = ''
    if presence:
        ds = max(8, round(size * 0.3))
        pc = t[presence]
        dot = (f'<span aria-hidden="true" style="position: absolute; right: -1px; bottom: -1px; width: {ds}px; height: {ds}px; '
               f'border-radius: 50%; background: {pc}; box-shadow: 0 0 0 2px {ring}"></span>')
    return (f'<span role="img" aria-label="{name}" style="position: relative; flex: 0 0 auto; width: {size}px; height: {size}px; '
            f'border-radius: {rad}; background: {bg}; color: {fg}; display: inline-flex; align-items: center; '
            f'justify-content: center; font-size: {fs}px; font-weight: 700; letter-spacing: .02em">{ini}{dot}</span>')


def stack(t, keys, size=24, ring=None):
    ring = ring or t['surface']
    out = []
    for i, k in enumerate(keys):
        ml = '0' if i == 0 else f'-{round(size*0.3)}px'
        out.append(f'<span style="margin-left: {ml}; border-radius: 50%; box-shadow: 0 0 0 2px {ring}; display: inline-flex">{avatar(t, k, size, ring=ring)}</span>')
    return f'<span style="display: inline-flex; align-items: center">{"".join(out)}</span>'


def logo(size=32, wordmark=True, color='#141824'):
    # Original Connect mark: two linked speech shapes forming a "C"
    mark = (f'<svg role="img" aria-label="Connect" width="{size}" height="{size}" viewBox="0 0 32 32" style="flex: 0 0 auto; display: block">'
            f'<rect x="0" y="0" width="32" height="32" rx="9" fill="#5B4FE9"></rect>'
            f'<path d="M21.5 10.2A8 8 0 1 0 21.5 21.8" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round"></path>'
            f'<circle cx="22.2" cy="16" r="2.2" fill="#FFB38A"></circle></svg>')
    if not wordmark:
        return mark
    return (f'<span style="display: inline-flex; align-items: center; gap: 10px">{mark}'
            f'<span style="font-size: {round(size*0.62)}px; font-weight: 800; letter-spacing: -.02em; color: {color}">Connect</span></span>')


FONT_LINK = ('<link rel="preconnect" href="https://fonts.googleapis.com">'
             '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="">'
             '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&amp;family=JetBrains+Mono:wght@400;500&amp;display=swap">')

FONT = "'Plus Jakarta Sans', Inter, system-ui, -apple-system, 'Segoe UI', sans-serif"
MONO = "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace"


def state_css(t):
    css = """
body{margin:0}
*{box-sizing:border-box}
button{font:inherit;color:inherit;border:0;background:none;padding:0;cursor:pointer}
input,textarea{font:inherit;color:inherit}
a{color:BRANDTEXT;text-decoration:none}a:hover{color:BRANDHOVER;text-decoration:underline}
:focus-visible{outline:2px solid BRAND;outline-offset:2px}
.ib{display:inline-flex;align-items:center;justify-content:center;border-radius:10px;color:TEXT2;background:transparent;transition:background .12s,color .12s}
.ib:hover{background:HOVER;color:TEXT}
.ib-on{background:TINT;color:BRANDTEXT}
.ib-on:hover{background:TINT;color:BRANDTEXT}
.rail{display:inline-flex;align-items:center;justify-content:center;border-radius:12px;color:TEXT2;background:transparent;position:relative;transition:background .12s}
.rail:hover{background:HOVER;color:TEXT}
.rail-on,.rail-on:hover{background:TINT;color:BRANDTEXT}
.row{display:flex;align-items:center;border-radius:10px;background:transparent;width:100%;text-align:left;transition:background .12s}
.row:hover{background:HOVER}
.row-on,.row-on:hover{background:TINT}
.btn-p{display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:10px;background:BRAND;color:#FFFFFF;font-weight:600;transition:background .12s}
.btn-p:hover{background:BRANDHOVER}
.btn-s{display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:10px;background:SURFACE;color:TEXT;font-weight:600;box-shadow:inset 0 0 0 1px BORDER2;transition:background .12s}
.btn-s:hover{background:HOVER}
.btn-g{display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:10px;background:transparent;color:TEXT;font-weight:600;transition:background .12s}
.btn-g:hover{background:HOVER}
.btn-d{display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:10px;background:DANGERFILL;color:#FFFFFF;font-weight:600}
.btn-d:hover{background:DANGERHOVER}
.chip{display:inline-flex;align-items:center;gap:6px;border-radius:999px;background:transparent;color:TEXT2;font-weight:600;box-shadow:inset 0 0 0 1px BORDER;transition:background .12s}
.chip:hover{background:HOVER;color:TEXT}
.chip-on,.chip-on:hover{background:TINT;color:BRANDTEXT;box-shadow:inset 0 0 0 1px TINT}
.rx{display:inline-flex;align-items:center;gap:6px;border-radius:999px;background:SURFACE;box-shadow:inset 0 0 0 1px BORDER;color:TEXT2;font-weight:600;transition:background .12s}
.rx:hover{background:HOVER}
.rx-on,.rx-on:hover{background:TINT;box-shadow:inset 0 0 0 1px BRANDTEXT;color:BRANDTEXT}
.msg{border-radius:12px;transition:background .12s}
.msg:hover{background:MSGHOVER}
.tab{display:inline-flex;align-items:center;gap:6px;color:TEXT2;font-weight:600;border-bottom:2px solid transparent}
.tab:hover{color:TEXT}
.tab-on,.tab-on:hover{color:TEXT;border-bottom-color:BRAND}
.composer:focus-within{box-shadow:0 0 0 3px TINT;border-color:BRAND}
.field{border-radius:10px;border:1px solid BORDER2;background:SURFACE;color:TEXT}
.field:focus{outline:none;border-color:BRAND;box-shadow:0 0 0 3px TINT}
textarea::placeholder,input::placeholder{color:MUTED;opacity:1}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.tnum{font-variant-numeric:tabular-nums}
.scroll::-webkit-scrollbar{width:10px}.scroll::-webkit-scrollbar-thumb{background:BORDER2;border-radius:10px;border:3px solid transparent;background-clip:content-box}
@keyframes blink{0%,80%,100%{opacity:.25}40%{opacity:1}}
.dot1,.dot2,.dot3{animation:blink 1.4s infinite both}.dot2{animation-delay:.2s}.dot3{animation-delay:.4s}
@keyframes shimmer{0%{opacity:.55}50%{opacity:1}100%{opacity:.55}}
.sk{animation:shimmer 1.6s ease-in-out infinite}
@media (max-width:1180px){.details{display:none !important}}
@media (max-width:820px){.convlist{display:none !important}.railnav{display:none !important}}
"""
    rep = {
        'BRANDTEXT': t['brandText'], 'BRANDHOVER': t['brandHover'], 'BRAND': t['brand'], 'TEXT2': t['text2'],
        'TEXT': t['text'], 'HOVER': t['hover'], 'TINT': t['tint'], 'SURFACE': t['surface'],
        'BORDER2': t['border2'], 'BORDER': t['border'], 'MUTED': t['muted'],
        'DANGERFILL': '#C42B2B' if t['name'] == 'light' else '#D93A3A',
        'DANGERHOVER': '#A82222' if t['name'] == 'light' else '#C42B2B',
        'MSGHOVER': '#F2F4F9' if t['name'] == 'light' else '#191D26',
    }
    for k in sorted(rep, key=len, reverse=True):
        css = css.replace(k, rep[k])
    return css


def page(title, body, css, props='{}', lang='en'):
    return f'''<!doctype html>
<html lang="{lang}">
<head>
<meta charset="utf-8">
<title>{title}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
{FONT_LINK}
<style>{css}</style>
</helmet>
{body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{props}'>
class Component extends DCLogic {{
renderVals() {{
return {{}};
}}
}}
</script>
</body>
</html>
'''

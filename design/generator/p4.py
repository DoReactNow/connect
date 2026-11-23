from kit import *


def glow(t):
    return ('<div aria-hidden="true" style="position: absolute; right: -220px; top: -260px; width: 760px; height: 760px; border-radius: 50%; '
            'background: radial-gradient(circle at 40% 40%, rgba(124,108,255,.35), rgba(196,140,240,.22) 40%, rgba(255,176,130,.18) 62%, rgba(255,255,255,0) 72%)"></div>')


def auth_page(t, inner, title, w=440):
    return raw(t, glow(t) + f'<div style="position: relative; height: 100%; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 24px; padding: 40px">'
               f'<div style="width: {w}px; max-width: 100%; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 20px; padding: 36px; box-shadow: 0 20px 60px rgba(20,24,36,.06)">{inner}</div>'
               f'<p style="margin: 0; font-size: 12px; color: {t["muted"]}">By continuing you agree to the <a href="#">Terms</a> and <a href="#">Privacy Policy</a> · jdconnect.in</p></div>', title)


def sso_btn(t, label, mark):
    return f'<button class="btn-s" style="width: 100%; height: 44px; font-size: 14px; gap: 10px">{mark}{label}</button>'


G = '<span aria-hidden="true" style="width: 18px; height: 18px; border-radius: 50%; background: conic-gradient(#EA4335 0 25%, #FBBC05 0 50%, #34A853 0 75%, #4285F4 0); display: inline-block"></span>'
MS = ('<span aria-hidden="true" style="display: grid; grid-template-columns: repeat(2, 8px); gap: 2px"><span style="width: 8px; height: 8px; background: #F25022"></span>'
      '<span style="width: 8px; height: 8px; background: #7FBA00"></span><span style="width: 8px; height: 8px; background: #00A4EF"></span><span style="width: 8px; height: 8px; background: #FFB900"></span></span>')


def signin():
    t = LIGHT
    inner = (f'{logo(36, True, t["text"])}<h1 style="margin: 28px 0 6px; font-size: 24px; line-height: 30px; font-weight: 700">Sign in to Connect</h1>'
             f'{sub(t, "Chat and tasks for your whole team.")}<div style="display: flex; flex-direction: column; gap: 10px; margin-top: 24px">'
             f'{sso_btn(t, "Continue with Google", G)}{sso_btn(t, "Continue with Microsoft", MS)}</div>'
             f'<div role="separator" style="display: flex; align-items: center; gap: 12px; margin: 20px 0; font-size: 12px; color: {t["muted"]}"><span style="flex: 1; height: 1px; background: {t["border"]}"></span>or<span style="flex: 1; height: 1px; background: {t["border"]}"></span></div>'
             f'{field(t, "em", "Work email", "", "you@company.com")}<button class="btn-p" style="width: 100%; height: 44px; font-size: 14px; margin-top: 12px">Send code</button>'
             f'<button class="btn-g" style="width: 100%; height: 40px; font-size: 14px; margin-top: 8px">{ic("building", 16)}Sign in with SSO</button>'
             f'<p style="margin: 20px 0 0; text-align: center; font-size: 14px; color: {t["text2"]}">New here? <a href="#" style="font-weight: 700">Create an organisation</a></p>')
    return auth_page(t, inner, 'Connect · Sign in')


def otp():
    t = LIGHT
    boxes = ''.join(f'<input aria-label="Digit {i+1}" class="field tnum" value="{d}" inputmode="numeric" maxlength="1" style="width: 52px; height: 60px; text-align: center; font-size: 24px; font-weight: 700; '
                    + (f'border-color: {t["brand"]}; box-shadow: 0 0 0 3px {t["tint"]}' if i == 4 else '') + '">' for i, d in enumerate(['4', '8', '2', '9', '', '']))
    inner = (f'<button class="btn-g" style="height: 32px; padding: 0 8px; font-size: 13px; margin-left: -8px">{ic("right", 15)}Back</button>'.replace(ic("right", 15), f'<span style="display: inline-flex; transform: rotate(180deg)">{ic("right", 15)}</span>')
             + f'<div style="width: 48px; height: 48px; border-radius: 14px; background: {t["tint"]}; display: flex; align-items: center; justify-content: center; margin-top: 18px">{ic("mail", 22, t["brandText"])}</div>'
             f'<h1 style="margin: 18px 0 6px; font-size: 24px; line-height: 30px; font-weight: 700">Check your email</h1>'
             f'{sub(t, "We sent a 6-digit code to <strong style=\"color: " + t["text"] + "\">amit@jdfusion.in</strong>. It expires in 10 minutes.")}'
             f'<fieldset style="border: 0; padding: 0; margin: 24px 0 0"><legend class="sr">Verification code</legend><div style="display: flex; gap: 8px; justify-content: space-between">{boxes}</div></fieldset>'
             f'<button class="btn-p" style="width: 100%; height: 44px; font-size: 14px; margin-top: 20px; opacity: .5" disabled="">Verify</button>'
             f'<p class="tnum" style="margin: 16px 0 0; text-align: center; font-size: 13px; color: {t["text2"]}">Didn’t get it? Resend in <strong style="color: {t["text"]}">0:42</strong> · <a href="#">Use a different email</a></p>')
    return auth_page(t, inner, 'Connect · Verify code')


STEPS = ['Organisation', 'Template', 'Invite', 'Get the apps']


def wizard(step, content, foot):
    t = LIGHT
    st = ''
    for i, s in enumerate(STEPS):
        done, cur = i < step, i == step
        circ = (f'<span style="width: 28px; height: 28px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 700; '
                + (f'background: {t["brand"]}; color: #FFFFFF">{ic("check", 14, "#FFFFFF", 3)}' if done else (f'background: {t["brand"]}; color: #FFFFFF; box-shadow: 0 0 0 4px {t["tint"]}">{i+1}' if cur else f'background: {t["hover"]}; color: {t["text2"]}">{i+1}')) + '</span>')
        st += (f'<li {"aria-current=" + chr(34) + "step" + chr(34) if cur else ""} style="display: flex; align-items: center; gap: 10px; flex: {0 if i == 3 else 1}">{circ}<span style="font-size: 13px; font-weight: {700 if cur else 600}; color: {t["text"] if (cur or done) else t["text2"]}; white-space: nowrap">{s}</span>'
               + (f'<span style="flex: 1; height: 2px; border-radius: 2px; background: {t["brand"] if done else t["border"]}; margin: 0 8px"></span>' if i < 3 else '') + '</li>')
    inner = (f'<div style="display: flex; align-items: center; margin-bottom: 28px">{logo(28, True, t["text"])}<span style="flex: 1"></span><span class="tnum" style="font-size: 13px; color: {t["text2"]}">Step {step+1} of 4</span></div>'
             f'<ol style="list-style: none; margin: 0 0 32px; padding: 0; display: flex; align-items: center">{st}</ol>{content}'
             f'<div style="display: flex; align-items: center; gap: 8px; margin-top: 28px; padding-top: 20px; border-top: 1px solid {t["border"]}">{foot}</div>')
    return raw(t, glow(t) + f'<div style="position: relative; height: 100%; display: flex; align-items: center; justify-content: center; padding: 40px">'
               f'<div style="width: 760px; max-width: 100%; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 20px; padding: 36px 40px; box-shadow: 0 20px 60px rgba(20,24,36,.06)">{inner}</div></div>',
               f'Connect · Create organisation · {STEPS[step]}')


def nav(t, back=True, next_='Continue', skip=False):
    return ((btn(t, 'Back', 'g') if back else '') + '<span style="flex: 1"></span>' + (btn(t, 'Skip for now', 'g') if skip else '') + btn(t, next_, 'p', hgt=40, fs=14))


def w1():
    t = LIGHT
    sizes = ''.join(f'<button class="chip{" chip-on" if on else ""}" aria-pressed="{"true" if on else "false"}" style="height: 34px; padding: 0 14px; font-size: 13px">{s}</button>' for s, on in [('1–10', False), ('11–50', True), ('51–200', False), ('201–1000', False), ('1000+', False)])
    c = (f'{h(t, "Tell us about your organisation", 22, "h1")}{sub(t, "You can change all of this later in Settings.")}'
         f'<div style="display: flex; gap: 24px; margin-top: 24px"><div style="flex: 0 0 120px; display: flex; flex-direction: column; align-items: center; gap: 8px">'
         f'<button aria-label="Upload logo" style="width: 96px; height: 96px; border-radius: 22px; border: 2px dashed {t["border2"]}; background: {t["well"]}; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; color: {t["text2"]}; font-size: 12px; font-weight: 600">{ic("image", 22)}Upload logo</button>'
         f'<span style="font-size: 11px; color: {t["muted"]}">PNG or SVG, 512px</span></div>'
         f'<div style="flex: 1; display: flex; flex-direction: column; gap: 16px">{field(t, "on", "Organisation name", "JD Fusion Pvt Ltd", state="focus")}'
         f'<div style="display: flex; flex-direction: column; gap: 6px"><span style="font-size: 13px; font-weight: 600">Your Connect address</span>'
         f'<div style="display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px; border-radius: 10px; background: {t["well"]}; border: 1px solid {t["border"]}; font-size: 14px">{ic("link", 15, t["muted"])}'
         f'<span style="color: {t["text2"]}">app.jdconnect.in/</span><strong>jdfusion</strong><span style="flex: 1"></span>{pill(t, ic("check", 11, "currentColor", 3) + "Available", "success", 11)}</div></div>'
         f'<div style="display: flex; flex-direction: column; gap: 8px"><span style="font-size: 13px; font-weight: 600">Team size</span><div role="group" aria-label="Team size" style="display: flex; gap: 8px; flex-wrap: wrap">{sizes}</div></div>'
         f'{select(t, "ind", "Industry", "Software & IT services")}</div></div>')
    return wizard(0, c, nav(t, False))


def w2():
    t = LIGHT
    def tc(name, icon, items, on=False):
        return (f'<button aria-pressed="{"true" if on else "false"}" style="text-align: left; padding: 16px; border-radius: 14px; background: {t["tint"] if on else t["surface"]}; '
                f'box-shadow: inset 0 0 0 {2 if on else 1}px {t["brand"] if on else t["border"]}; display: flex; flex-direction: column; gap: 10px">'
                f'<span style="display: flex; align-items: center; gap: 10px"><span style="width: 34px; height: 34px; border-radius: 10px; background: {t["surface"] if on else t["hover"]}; display: flex; align-items: center; justify-content: center">{ic(icon, 17, t["brandText"] if on else t["text2"])}</span>'
                f'<strong style="font-size: 15px; flex: 1">{name}</strong>{ic("circlecheck", 18, t["brandText"], 2) if on else ""}</span>'
                f'<span style="font-size: 12px; line-height: 18px; color: {t["text2"]}">{items}</span></button>')
    c = (f'{h(t, "Pick a starting template", 22, "h1")}{sub(t, "We’ll create these channels and projects. Delete or rename anything later.")}'
         f'<div style="display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-top: 22px">'
         + tc('Sales', 'flag', '#sales-pipeline, #deals-won, #leads · Project: Pipeline follow-ups')
         + tc('Support', 'help', '#support-escalations, #customer-feedback · Project: Ticket queue (claimable)')
         + tc('Engineering', 'code', '#frontend, #backend, #incidents, #releases · Projects: Sprint board, Bugs', True)
         + tc('HR', 'users', '#announcements, #hiring, #people-ops · Projects: Hiring pipeline, Onboarding')
         + tc('General', 'chat', '#general, #random, #announcements · Project: Team to-dos')
         + f'<button style="padding: 16px; border-radius: 14px; border: 1px dashed {t["border2"]}; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; color: {t["text2"]}; font-size: 13px; font-weight: 600">{ic("plus", 18)}Start empty</button>'
         + '</div>')
    return wizard(1, c, nav(t))


def w3():
    t = LIGHT
    chips = ''.join(f'<span style="display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 6px 0 10px; border-radius: 999px; background: {bg}; color: {fg}; font-size: 13px; font-weight: 600">{e}'
                    f'<button aria-label="Remove {e}" style="display: flex">{ic("x", 13, "currentColor", 2)}</button></span>'
                    for e, bg, fg in [('priya@jdfusion.in', t['tint'], t['brandText']), ('ravi@jdfusion.in', t['tint'], t['brandText']), ('ananya@jdfusion.in', t['tint'], t['brandText']), ('karan@gmial.com', t['dangerTint'], t['danger'])])
    imp = lambda name, sub_, col, letter: (f'<button class="btn-s" style="height: 64px; padding: 0 14px; justify-content: flex-start; gap: 12px; flex: 1; text-align: left">'
                                           f'<span style="width: 36px; height: 36px; border-radius: 10px; background: {col}; color: #FFFFFF; display: flex; align-items: center; justify-content: center; font-weight: 800">{letter}</span>'
                                           f'<span style="display: flex; flex-direction: column"><span style="font-size: 14px">Import from {name}</span><span style="font-size: 12px; font-weight: 500; color: {t["text2"]}">{sub_}</span></span></button>')
    c = (f'{h(t, "Invite your teammates", 22, "h1")}{sub(t, "Connect works best with your whole team. You only pay for people who are active.")}'
         f'<div style="display: flex; flex-direction: column; gap: 6px; margin-top: 22px"><label for="inv" style="font-size: 13px; font-weight: 600">Email addresses</label>'
         f'<div class="field" style="min-height: 84px; padding: 8px; display: flex; flex-wrap: wrap; gap: 6px; align-content: flex-start; border-color: {t["brand"]}; box-shadow: 0 0 0 3px {t["tint"]}">{chips}'
         f'<input id="inv" placeholder="Add more, separated by commas" style="flex: 1; min-width: 200px; border: 0; outline: none; background: transparent; font-size: 14px; height: 28px"></div>'
         f'<span style="font-size: 12px; color: {t["danger"]}">“karan@gmial.com” looks like a typo — did you mean gmail.com?</span></div>'
         f'<div style="display: flex; gap: 10px; margin-top: 16px">{select(t, "role", "Invite as", "Member", "200px")}'
         f'<div style="flex: 1; display: flex; flex-direction: column; gap: 6px"><span style="font-size: 13px; font-weight: 600">Or share a link</span><div style="display: flex; gap: 8px">'
         f'<div style="flex: 1; display: flex; align-items: center; height: 40px; padding: 0 12px; border-radius: 10px; background: {t["well"]}; border: 1px solid {t["border"]}; font-size: 13px; color: {t["text2"]}; white-space: nowrap; overflow: hidden">jdconnect.in/join/jdfusion-7Hk2p</div>'
         f'{btn(t, "Copy invite link", "s", "link", hgt=40)}</div></div></div>'
         f'<div style="display: flex; align-items: center; gap: 12px; margin-top: 18px; padding: 14px; border-radius: 12px; border: 1px dashed {t["border2"]}">{ic("users", 20, t["text2"])}'
         f'<span style="flex: 1; font-size: 13px; color: {t["text2"]}">Adding a whole team? Upload a CSV with name, email, department and manager.</span>'
         f'<button class="btn-s" style="height: 36px; padding: 0 14px; gap: 8px">{ic("download", 16)}Upload CSV</button></div>')
    return wizard(2, c, nav(t, next_='Send 3 invites', skip=True))


def w4():
    t = LIGHT
    app = lambda name, sub_, icon: (f'<div style="padding: 16px; border-radius: 14px; border: 1px solid {t["border"]}; display: flex; flex-direction: column; gap: 10px">'
                                    f'<span style="width: 36px; height: 36px; border-radius: 10px; background: {t["hover"]}; display: flex; align-items: center; justify-content: center">{ic(icon, 18, t["text2"])}</span>'
                                    f'<strong style="font-size: 14px">{name}</strong><span style="font-size: 12px; color: {t["text2"]}; margin-top: -6px">{sub_}</span>{btn(t, "Download", "s", "download", hgt=30, fs=12)}</div>')
    qr = ''.join(f'<span style="background: {"#141824" if ((i * 7 + i // 9 * 3) % 5 < 2 or i in (0, 1, 2, 9, 11, 18, 19, 20, 6, 7, 8, 15, 17, 24, 25, 26, 54, 55, 56, 63, 65, 72, 73, 74)) else "transparent"}"></span>' for i in range(81))
    c = (f'{h(t, "Get Connect everywhere", 22, "h1")}{sub(t, "Desktop apps keep notifications reliable. Mobile keeps you reachable on the go.")}'
         f'<div style="display: flex; gap: 20px; margin-top: 22px"><div style="flex: 1; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px">'
         + app('Windows', 'Windows 10 and later', 'monitor') + app('macOS', 'Apple silicon & Intel', 'monitor') + app('Linux', '.deb · .rpm · AppImage', 'monitor')
         + app('Android', 'Google Play', 'phone') + app('iOS', 'App Store', 'phone')
         + f'<div style="padding: 16px; border-radius: 14px; background: {t["tint"]}; display: flex; flex-direction: column; gap: 6px; justify-content: center"><strong style="font-size: 14px; color: {t["brandText"]}">Web</strong><span style="font-size: 12px; color: {t["text2"]}">app.jdconnect.in/jdfusion — you’re using it now</span></div></div>'
         f'<div style="flex: 0 0 200px; padding: 18px; border-radius: 14px; border: 1px solid {t["border"]}; display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center">'
         f'<div role="img" aria-label="QR code to download the mobile app" style="width: 140px; height: 140px; padding: 10px; background: #FFFFFF; border-radius: 10px; border: 1px solid {t["border"]}; display: grid; grid-template-columns: repeat(9, 1fr); grid-template-rows: repeat(9, 1fr)">{qr}</div>'
         f'<span style="font-size: 13px; font-weight: 600">Scan to get the mobile app</span><span style="font-size: 12px; color: {t["text2"]}">Opens the right store for your phone</span></div></div>')
    return wizard(3, c, nav(t, next_='Go to Connect'))


def org_switcher():
    t = LIGHT
    def org(name, ini, grad, sub_, n=None, cur=False, guest=False):
        return (f'<button class="row" style="gap: 12px; padding: 8px 10px; {("background: " + t["tint"]) if cur else ""}">'
                f'<span style="width: 36px; height: 36px; border-radius: 10px; background: {grad}; color: #FFFFFF; font-size: 13px; font-weight: 800; display: flex; align-items: center; justify-content: center">{ini}</span>'
                f'<span style="flex: 1; min-width: 0; display: flex; flex-direction: column"><span style="display: flex; align-items: center; gap: 6px; font-size: 14px; font-weight: 700">{name}{pill(t, "Guest", "neutral", 11) if guest else ""}</span>'
                f'<span style="font-size: 12px; color: {t["text2"]}">{sub_}</span></span>'
                + (count(t, n) if n else '') + (ic('check', 16, t['brandText'], 2) if cur else '') + '</button>')
    pop = (f'<div role="menu" aria-label="Switch organisation" style="position: absolute; left: 72px; top: 12px; width: 320px; padding: 8px; border-radius: 16px; background: {t["surface"]}; border: 1px solid {t["border"]}; box-shadow: {t["shadow"]}; z-index: 5">'
           f'<div style="padding: 8px 10px 6px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}">Your organisations</div>'
           + org('JD Fusion', 'JD', 'linear-gradient(135deg,#1D4ED8,#60A5FA)', 'jdfusion · 57 members', cur=True)
           + org('Botgorithm', 'B', 'linear-gradient(135deg,#7C3AED,#C084FC)', 'botgorithm · 6 members', '2')
           + f'<div style="padding: 10px 10px 6px; font-size: 12px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; color: {t["text2"]}">Guest access</div>'
           + org('Acme Pvt Ltd', 'AC', 'linear-gradient(135deg,#B45309,#F59E0B)', '2 shared channels', guest=True)
           + f'<div style="height: 1px; background: {t["border"]}; margin: 6px 0"></div>'
           + f'<button class="row" style="gap: 12px; height: 38px; padding: 0 10px; font-size: 14px">{ic("userplus", 17, t["text2"])}Join another organisation</button>'
           + f'<button class="row" style="gap: 12px; height: 38px; padding: 0 10px; font-size: 14px">{ic("plus", 17, t["text2"])}Create organisation</button></div>')
    base = page('Connect · Org switcher', app_body(t), state_css(t), P1440)
    idx = base.rfind('</div>\n</x-dc>')
    return base[:idx] + pop + base[idx:]


def empties():
    t = LIGHT
    def es(icon, title, body, actions, bg_icon=None):
        return (f'<div style="display: flex; flex-direction: column; align-items: center; text-align: center; max-width: 340px">'
                f'<span style="width: 64px; height: 64px; border-radius: 20px; background: {t["tint"]}; display: flex; align-items: center; justify-content: center">{ic(icon, 28, t["brandText"])}</span>'
                f'<h2 style="margin: 18px 0 6px; font-size: 18px; font-weight: 700">{title}</h2><p style="margin: 0; font-size: 14px; line-height: 21px; color: {t["text2"]}">{body}</p>'
                f'<div style="display: flex; gap: 8px; margin-top: 18px; flex-wrap: wrap; justify-content: center">{actions}</div></div>')
    pane = lambda label, inner: (f'<section aria-label="{label}" style="flex: 1; min-width: 0; display: flex; flex-direction: column; background: {t["surface"]}; border: 1px solid {t["border"]}; border-radius: 16px; overflow: hidden">'
                                 f'<div style="padding: 14px 18px; border-bottom: 1px solid {t["border"]}; font-size: 13px; font-weight: 700; color: {t["text2"]}">{label}</div>'
                                 f'<div style="flex: 1; display: flex; align-items: center; justify-content: center; padding: 30px; background: {t["well"]}">{inner}</div></section>')
    ch = es('hash', 'This is the start of #design', 'Ananya created this channel today. Share files, give feedback and track design tasks here.',
            btn(t, 'Add people', 'p', 'userplus') + btn(t, 'Set a topic', 's') + btn(t, 'Link a project', 's'))
    tk = es('circlecheck', 'You’re all caught up 🎉', 'No tasks due today. Upcoming work shows here a day before it’s due.', btn(t, 'View upcoming', 's') + btn(t, 'New task', 'g', 'plus'))
    sr = es('search', 'No results for “invoce”', 'Check the spelling, or try fewer filters. Showing results for <a href="#" style="font-weight: 700">invoice</a> instead?',
            btn(t, 'Clear filters', 's') + btn(t, 'Search all channels', 'g'))
    return raw(t, f'<div style="height: 100%; display: flex; gap: 16px; padding: 40px">{pane("Empty channel", ch)}{pane("No tasks", tk)}{pane("No search results", sr)}</div>', 'Connect · Empty states')


SCREENS = [('AuthSignIn', signin, 'Sign in'), ('AuthOTP', otp, 'Verify code (OTP)'), ('OrgWizard1', w1, 'Create org · 1 Organisation'),
           ('OrgWizard2', w2, 'Create org · 2 Template'), ('OrgWizard3', w3, 'Create org · 3 Invite'), ('OrgWizard4', w4, 'Create org · 4 Apps'),
           ('OrgSwitcher', org_switcher, 'Org switcher'), ('EmptyStates', empties, 'Empty states')]

if __name__ == '__main__':
    import sys
    for n, f, _ in SCREENS:
        open(f'{sys.argv[1]}/{n}.dc.html', 'w').write(f())

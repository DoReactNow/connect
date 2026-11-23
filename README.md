# Connect

Team chat + task management for companies, with a lead-intake module. Built for **JD Fusion** first, multi-tenant from day one. No audio/video calls.

- Web: app.jdconnect.in · Desktop (macOS/Windows/Linux) · Mobile (Android, then iOS)
- Design canvas (all screens): see `design/` — boards are `.dc.html` files plus `canvas.json`
- Design tokens: `packages/tokens/` (`tokens.json`, `tokens.css`, `tailwind-preset.cjs`)

## Docs
- `docs/BUILD_PLAN.md` — phases 0–6 with scope and exit tests
- `docs/DECISIONS.md` — risks & decisions log
- `docs/STACK.md` — proposed tech stack (Phase 0, awaiting confirmation)
- `docs/PHASE0.md` — Phase 0 step checklist
- `docs/DESIGN_PROMPTS.md` — the original design brief

## Regenerating the design boards
```
cd design/generator && for f in main ds p2 p3 p4 p5 p6 p7 p8 risks2 plan; do python3 $f.py ../boards; done
```

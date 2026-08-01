# 2607310441 Client i18n locale fallback

## Problem

Static HTML clients often hard-code one language; switching later requires hunting every string in markup and JS. Browser `navigator.language` also varies (`zh`, `zh-CN`, `zh-Hans`), while product defaults may be English.

## Method

1. **Catalog files first** — put all UI copy in `i18n/{en,zh-CN}.json` with dotted keys; keep HTML English as visible fallback before apply.
2. **Tiny runtime** — one `i18n.js`: detect `localStorage` → `navigator.language` → normalize → **default `en`**; `t(key, vars)`, `setLocale`, `apply` for `data-i18n` / `data-i18n-title` / `data-i18n-attr`.
3. **Normalize aggressively** — map any `zh*` to `zh-CN`, any `en*` to `en`, unknown → `en`. Missing catalog fetch falls back to `en.json`.
4. **Static + dynamic** — declarative attributes for markup; JS `t()` for notes, alerts, 3D labels; listen `heatiris:locale` to re-render stateful UI.
5. **Policy copy with schema** — when sync rules change (e.g. L3/L4 opt-in), update locale strings and README together so UI never contradicts protocol redlines.

## Checklist

- [ ] Default document `lang="en"`
- [ ] Toolbar EN | 中文 writes `localStorage.heatiris_locale`
- [ ] Smoke: walk en/zh keys for titles, L3/L4 tags, start/end labels
- [ ] No outdated “never sync globally” wording for L3/L4

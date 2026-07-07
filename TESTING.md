# Testing — Ultimate Global Quest Exchange

This is the test suite actually run against this codebase, not a hypothetical one. Config files for all three tools are included in the repo root so you can re-run them any time you change something.

## 1. HTML validation — `html-validate`

Catches structural errors, accessibility gaps, and invalid markup.

```bash
npx html-validate index.html listing.html sell.html account.html auth.html admin.html
```

Config: `.htmlvalidate.json`. Currently **0 errors** across all six pages.

**What it actually caught here, first run:** 18 buttons defaulting to `type="submit"` (a real bug — a button with no explicit type inside a `<form>` submits that form when clicked, not just a style nit), one unescaped `&` that should have been `&amp;`, one icon-only button with no accessible name for screen readers, and one password field missing the `autocomplete` attribute password managers rely on. All fixed.

## 2. CSS linting — `stylelint`

```bash
npx stylelint "styles.css" "**/*.html"
```

Config: `.stylelintrc.json`, extending `stylelint-config-standard`. Two rules are deliberately turned off from the default config:
- `color-function-alias-notation` — the standard config wants modern `rgb(0 0 0 / 0.1)` syntax; this project keeps `rgba(0,0,0,0.1)` instead, because the modern syntax needs newer browser versions (~2022+) and there's no functional difference. Compatibility won over lint purity here — worth knowing if you ever wonder why this rule is off.
- A few purely stylistic rules (`selector-class-pattern`, `no-descending-specificity`) that don't reflect a real bug either way.

Currently **0 errors**.

## 3. JavaScript linting — `eslint`

The tricky part: `config.js`, `app.js`, and each page's inline script aren't separate modules — they're globals meant to run together in one execution context, in that load order. Linting them individually produces false "undefined variable" and "unused variable" noise. The real test bundles them the way the browser actually sees them:

```bash
mkdir -p /tmp/lint_check
for page in index listing sell account; do
  python3 -c "
import re
html = open('$page.html').read()
inline = re.findall(r'<script>(.*?)</script>', html, re.DOTALL)[0]
open('/tmp/lint_check/bundle_$page.js','w').write(open('config.js').read()+'\n'+open('app.js').read()+'\n'+inline)
"
done
for page in auth admin; do
  python3 -c "
import re
html = open('$page.html').read()
inline = re.findall(r'<script>(.*?)</script>', html, re.DOTALL)[0]
open('/tmp/lint_check/bundle_$page.js','w').write(open('config.js').read()+'\n'+open('app.js').read()+'\n'+inline)
"
done
cp /tmp/lint_check/*.js .   # eslint needs the bundle inside the project so it finds eslint.config.js
npx eslint bundle_*.js
rm bundle_*.js
```

Config: `eslint.config.js` (flat config format, required by ESLint 9+). Real errors this caught: `admin.html` had its own local `logOut()` that silently shadowed the shared one in `app.js` — a genuine duplication bug, not just style — and a missing `location` global in the lint config itself (false positive, fixed in the config). Currently **0 errors**; remaining warnings are expected "unused variable" noise, since each page only uses a subset of the shared library on purpose.

## 4. Manual checks worth doing before every deploy

Automated tools can't see everything. These need a human:

- **Auth matrix** — sign up as buyer, seller, and (after manually promoting yourself via SQL) admin; confirm each role lands on the right page and can't reach the others' restricted actions.
- **RLS spot-check** — open the browser console while logged in as a non-admin, and try `supabase.from('profiles').select('*')` directly. It should return only your own row, never everyone's, regardless of what the frontend code does.
- **XSS smoke test** — list an animal with a species name like `<img src=x onerror=alert(1)>` and confirm it renders as literal text everywhere it shows up (home grid, listing detail, admin queue), not as a popup.
- **Broken-link check** — click every nav link and button on every page at least once; confirm none 404 (the six files must stay in the same folder, since they reference each other by relative filename).
- **Mobile pass** — resize to a phone width on the listings grid, the seller form, and the admin tables; confirm nothing overflows or overlaps.
- **Lighthouse** (built into Chrome DevTools → Lighthouse tab) — run against the deployed URL for a performance/accessibility/SEO score; not part of this automated suite since it needs a live URL, not local files.

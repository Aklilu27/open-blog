# Verification notes for `posts/2026/speculative-decoding`

This folder is a **self-contained, reproducible harness** for the article. A
reviewer can clone the fork and run, from this directory:

```
npm install
npm run verify
```

`npm run verify` runs five stages; all five must pass:

| Stage | Command | What it validates |
| --- | --- | --- |
| build | `tsc -p tsconfig.compile.json` | The **real** article components (`../Acceptance.tsx`, `../DraftLength.tsx`, `../Mixture.tsx`, `../Roofline.tsx`) compile cleanly under strict TypeScript — the content-repo substitute for a production build of the component code |
| typecheck | `tsc --noEmit -p tsconfig.json` | Strict type-checking over the same four files — the substitute for lint in this content-only fork (no ESLint config ships here) |
| test | `node test.js && node test-boundaries.js` | jsdom + Testing Library render all four components in a simulated DOM and drive every interaction: slider states, numeric readouts, the Roofline crosshair drag, the Mixture bias card and convexity plot |
| audit | `python audit_math.py` | Re-derives **every number in the article and in the components** from first principles (117 checks): acceptance sampling, draft-length economics, the Jensen mixture gap, the Roofline worked example, the published Chen/Leviathan figures, and every displayed Roofline/Mixture value |
| mdx | `node mdx-check.mjs` | Compiles `../index.mdx` with `@mdx-js/mdx` + `remark-math` (the site's MDX + KaTeX-delimiter pipeline) and asserts the four component imports, frontmatter export, and math tokenization |

## Recorded result (last run)

```
ALL INTERACTION TESTS PASSED
ALL BOUNDARY TESTS PASSED
RESULT: ALL PASS              (audit_math.py, 117 checks)
MDX COMPILE OK (74777 bytes of compiled JS)
```

Key spot checks asserted by the harness:

- Roofline defaults (H100, 70B, B=1, K=6): ridge 295, decode intensity 1.00,
  verification intensity 7.00, 41.8 ms, 24 tokens/s, β ≈ 0; the probe sits at
  the ridge and reads "989 TFLOP/s (100.0% of peak)"
- B=16 → intensity 16.0, 5.4% of peak, 383 tokens/s; A100 → ridge 156,
  70.0 ms decode; B=64, K=8 → verification compute-bound, ratio 1.95, β > 0
- Mixture planner bias at defaults (ᾱ = 0.8, s = 0.15, K = 8): +17.7%;
  zero at K = 1, matching the closed-form Jensen gap exactly
- Article's published-figure spot checks: Chen XSum 1.92×/2.01×, HumanEval
  2.46×; Leviathan 2.3–3.4× regime predictions

## Honest scope note

This is a **content-only fork**: the production site build, routing, and
hydration live in the private `open-blog` site repository and cannot run here.
The harness substitutes the closest reproducible evidence: strict TypeScript
compilation of the real component files (build/lint), jsdom rendering with
full interaction driving (routing-adjacent rendering), and a real MDX compile
with the site's math plugin. For a visual check, `../preview/` bundles the
same four components with esbuild into a static page served by
`python -m http.server` (see `preview/index.html`), which mounts each
component with `ReactDOM.createRoot` exactly as the site does.

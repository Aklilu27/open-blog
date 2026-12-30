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
| audit | `python audit_math.py` | Re-derives **every number in the article and in the components** from first principles (227 checks): acceptance sampling, draft-length economics, the Jensen mixture gap, the Roofline worked example with tensor parallelism and KV-cache traffic (including the β = 0.01 reconciliation), the published Chen/Leviathan figures, and every displayed Roofline/Mixture value |
| mdx | `node mdx-check.mjs` | Compiles `../index.mdx` with `@mdx-js/mdx` + `remark-math` (the site's MDX + KaTeX-delimiter pipeline) and asserts the four component imports, frontmatter export, and math tokenization |

## Recorded result (last run)

```
ALL INTERACTION TESTS PASSED
ALL BOUNDARY TESTS PASSED
RESULT: ALL PASS              (audit_math.py, 227 checks)
MDX COMPILE OK (81235 bytes of compiled JS)
```

Key spot checks asserted by the harness:

- Roofline defaults (H100, 70B, 8-way tensor parallelism, B=1, K=6, 4K
  context): ridge 295, 17.5 GB weight shard per GPU (fit badge passes),
  decode intensity 0.99, verification intensity 6.56, 5.3 ms, 190 tokens/s,
  β ≈ 0.01; the probe sits at the ridge and reads "989 TFLOP/s (100.0% of
  peak)"; with GPU count 1 the 70B model reports "does not fit"
  (140 GB > 80 GB)
- Probe drag maps to the plot area, not the full SVG: dragging to the
  plot-area midpoint (viewBox x = 52 + 554/2 = 329) reads I = 10^1.5 = 31.6;
  the full-SVG midpoint (x = 310) would not
- Worked-example β reconciliation: with the KV re-read tax restored
  (d = c + β = 0.11), S5 = 2.380, S6 = 2.380 (peak), S7 = 2.351, the
  marginal test passes at K = 6 (α⁶/d ≈ 2.383 > S5) and fails at K = 7
  (α⁷/d ≈ 1.907 ≤ S6), the optimum stays at K = 6 → ≈2.2 ms, ≈456 tokens/s
- Context sweep: L=32K → verify ratio 1.43, β ≈ 0.07 (KV-dominated);
  B=64, K=8, L=512 → verification compute-bound, ratio 1.81, β > 0
- B=16 → decode intensity 13.9, 4.7% of peak, 2656 tokens/s; A100 → ridge
  156, 8.8 ms decode; 7B model → 0.54 ms
- Mixture planner bias at defaults (ᾱ = 0.8, gap 0.3, easy share 50%,
  K = 8): +17.7%; the easy-request share sweeps 10%–90% with the class gap
  clamped so both classes stay in [0, 1]; the displayed closed-form gap
  matches the exact class-averaged gap at every share (share 40% → +18.8%)
- Article's published-figure spot checks: Chen XSum 1.92×/2.01×, HumanEval
  2.46×; Leviathan 2.3–3.4× regime predictions

## Honest scope note

This is a **content-only fork**: the production site build, routing, and
hydration live in the private `open-blog` site repository and cannot run here.
The harness substitutes the closest reproducible evidence: strict TypeScript
compilation of the real component files (build/lint), jsdom rendering with
full interaction driving (routing-adjacent rendering), and a real MDX compile
with the site's math plugin. For a visual check, a local-only preview harness (kept outside this fork, beside the checkout) bundles the same four components with esbuild into a static page served by `python -m http.server`, which mounts each component with `ReactDOM.createRoot` exactly as the site does.

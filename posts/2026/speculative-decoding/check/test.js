// Interaction smoke test: renders each component in jsdom, moves every slider,
// and asserts the displayed values against independently computed references.
// NOTE: jsdom globals MUST be installed before react-dom is required, because
// react-dom captures canUseDOM at module load; otherwise range-input change
// events take the IE9 polyfill path and onChange never fires.
const assert = require('node:assert')
const { JSDOM } = require('jsdom')

const dom = new JSDOM('<!doctype html><html><body></body></html>')
global.window = dom.window
global.document = dom.window.document
global.navigator = { userAgent: 'node.js' }
global.HTMLElement = dom.window.HTMLElement
global.HTMLInputElement = dom.window.HTMLInputElement
// jsdom 24 lacks PointerEvent; polyfill it so pointerdown/pointermove events
// carry clientX (the Roofline probe drag test depends on it).
if (!dom.window.PointerEvent) {
  dom.window.PointerEvent = class PointerEvent extends dom.window.MouseEvent {}
}

const React = require('react')
const { render, fireEvent, cleanup } = require('@testing-library/react')

const Acceptance = require('./dist/Acceptance').Acceptance
const DraftLength = require('./dist/DraftLength').DraftLength
const Mixture = require('./dist/Mixture').Mixture
const Roofline = require('./dist/Roofline').Roofline

function N(alpha, K) {
  let t = 0
  for (let i = 0; i <= K; i++) t += Math.pow(alpha, i)
  return t
}

function setRange(container, ariaLabel, value) {
  const input = container.querySelector(`input[aria-label="${ariaLabel}"]`)
  assert.ok(input, `slider not found: ${ariaLabel}`)
  fireEvent.change(input, { target: { value: String(value) } })
  return input
}

let failures = 0
function check(name, actual, expected, tol = 0.001) {
  const ok = Math.abs(actual - expected) <= tol
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: ${actual} (expected ${expected})`)
}

// ---------- Acceptance ----------
{
  let { container } = render(React.createElement(Acceptance))
  // defaults: draft = [0.1, 0.3, 0.6] vs target [0.6, 0.3, 0.1] -> alpha = 0.5
  let text = container.textContent
  assert.ok(text.includes('0.500'), 'default alpha 0.500 shown')
  // per-token identity readouts at defaults: token C has a(x) = 0.10/0.60 = 0.17, r(x) = 0.00
  assert.ok(text.includes('a(x) = 0.17'), 'token C acceptance probability 0.17 at defaults')
  assert.ok(text.includes('= 0.10 = p'), 'per-token identity q·a + (1−α)·r = p shown')
  setRange(container, 'Draft-to-target interpolation, percent', 1)
  text = container.textContent
  assert.ok(text.includes('1.000'), 'alpha=1.000 at weight 1')
  assert.ok(text.includes('0.000'), 'TV=0.000 at weight 1')
  setRange(container, 'Draft-to-target interpolation, percent', 0.5)
  // draft = [0.35, 0.30, 0.35]; accepted = 0.35+0.30+0.10 = 0.75
  text = container.textContent
  assert.ok(text.includes('0.750'), 'alpha=0.750 at weight 0.5')
  assert.ok(text.includes('0.250'), 'TV=0.250 at weight 0.5')
  // reconstruction: every token row shows p values
  assert.ok(text.includes('p = 0.60') && text.includes('p = 0.30') && text.includes('p = 0.10'), 'target column intact')
  console.log('PASS Acceptance slider states')
  cleanup()
}

// ---------- DraftLength ----------
{
  let { container } = render(React.createElement(DraftLength))
  // defaults alpha=0.8, c=0.05, beta=0.02 -> d=0.07: best K=7 (S=2.7927), first fail K=8
  let text = container.textContent
  assert.ok(text.includes('K = 7'), 'best K = 7 by default')
  assert.ok(text.includes('K = 8'), 'first non-improving K = 8 by default')
  assert.ok(text.includes('2.79'), 'best speedup 2.79x shown')
  // row-level: S_7 > S_8, marginal test flips
  const addK = text.match(/add K/g)
  const stop = text.match(/stop/g)
  assert.ok(addK && addK.length === 7, '7 rows marked add K')
  assert.ok(stop && stop.length >= 9, 'rows after K=7 marked stop')

  setRange(container, 'Acceptance probability α', 0.5)
  setRange(container, 'Draft cost c', 0.5)
  setRange(container, 'Extra verification cost β', 0.3)
  // d = 0.8 > alpha: no benefit at all; S_1 = 1.5/1.8 = 0.833
  text = container.textContent
  assert.ok(text.includes('0.83'), 'S_1 = 0.83 shown when d > alpha')
  assert.ok(text.includes('No speculation: K = 0 is optimal'), 'no-benefit warning shown')

  setRange(container, 'Acceptance probability α', 0.99)
  setRange(container, 'Draft cost c', 0.01)
  setRange(container, 'Extra verification cost β', 0)
  text = container.textContent
  assert.ok(text.includes('none ≤ 16'), 'boundary case: no decline through K=16')

  // reset to defaults: curve, derivation panel, and marginal readout at the optimum
  setRange(container, 'Acceptance probability α', 0.8)
  setRange(container, 'Draft cost c', 0.05)
  setRange(container, 'Extra verification cost β', 0.02)
  text = container.textContent
  assert.ok(text.includes('Where the marginal rule comes from'), 'derivation panel present')
  assert.ok(container.querySelector('svg[role="img"]'), 'speedup curve svg present')
  assert.ok(text.includes('2.996'), 'best marginal α^7/(c+β) = 2.996 shown')
  assert.ok(text.includes('2.78'), 'previous average S_6 = 2.78x shown')
  assert.ok(text.includes('0.210'), 'marginal benefit ΔN = α^7 = 0.210 shown')
  assert.ok(text.includes('K* = 7'), 'optimal draft length marker K* = 7 shown')
  assert.ok(text.includes('ΔN') && text.includes('ΔD'), 'marginal benefit/cost columns shown')
  cleanup()
}

// ---------- Mixture ----------
{
  let { container } = render(React.createElement(Mixture))
  // defaults: gap=0.30, share=0.5 -> a=0.95/0.65, K=8, d=0.05
  const meanTokens = N(0.8, 8)
  const mixTokens = (N(0.95, 8) + N(0.65, 8)) / 2
  const rc = 1 + 8 * 0.05
  let text = container.textContent
  assert.ok(text.includes(meanTokens.toFixed(3)), `mean tokens ${meanTokens.toFixed(3)} shown`)
  assert.ok(text.includes(mixTokens.toFixed(3)), `mixture tokens ${mixTokens.toFixed(3)} shown`)
  check('gap at defaults', mixTokens - meanTokens, 0.768)
  assert.ok(text.includes('+0.768'), 'Jensen gap +0.768 shown')
  check('mean speedup default', meanTokens / rc, 4.329 / 1.4, 0.002)
  assert.ok(text.includes('3.09'), 'mean-based speedup 3.09x shown')
  assert.ok(text.includes('3.64'), 'mixture speedup 3.64x shown')

  // gap decomposition: exact, closed-form sum, leading ½N″(ᾱ)g²w(1−w) term, curvature
  assert.ok(text.includes('exact = 0.7676'), 'gap exact 0.7676 shown')
  assert.ok(text.includes('summed = 0.7676'), 'closed-form sum 0.7676 shown')
  assert.ok(text.includes('0.7363'), 'leading term ½N″(ᾱ)g²w(1−w) = 0.7363 shown')
  assert.ok(text.includes('65.451'), 'curvature N″(ᾱ) = 65.451 shown')
  // planner bias: S_K inherits N_K's convexity at shared cost
  assert.ok(text.includes('+17.7%'), 'planner bias +17.7% shown')
  assert.ok(container.querySelector('svg[role="img"]'), 'convexity svg present')

  // adjustable mix: share w=0.4 -> a=0.98/0.68, mixture 5.142, gap +0.813, bias +18.8%
  setRange(container, 'Easy-request share, percent', 40)
  const mix40 = 0.4 * N(0.98, 8) + 0.6 * N(0.68, 8)
  text = container.textContent
  assert.ok(text.includes('α = 0.98'), 'easy class α = 0.98 at w=0.4')
  assert.ok(text.includes('α = 0.68'), 'hard class α = 0.68 at w=0.4')
  assert.ok(text.includes(mix40.toFixed(3)), `mixture tokens ${mix40.toFixed(3)} at w=0.4`)
  const gap40 = mix40 - meanTokens
  assert.ok(text.includes(`+${gap40.toFixed(3)}`), `gap +${gap40.toFixed(3)} at w=0.4`)
  assert.ok(text.includes(`exact = ${gap40.toFixed(4)}`), `gap exact ${gap40.toFixed(4)} at w=0.4`)
  assert.ok(text.includes(`summed = ${gap40.toFixed(4)}`), 'closed form matches exact at w=0.4')
  assert.ok(text.includes('0.7069'), 'leading term 0.7069 at w=0.4')
  assert.ok(text.includes('+18.8%'), 'planner bias +18.8% at w=0.4')
  setRange(container, 'Easy-request share, percent', 50)

  setRange(container, 'Acceptance gap between classes, probability', 0)
  text = container.textContent
  assert.ok(text.includes('+0.000'), 'gap is +0.000 at zero gap')

  setRange(container, 'Acceptance gap between classes, probability', 0.38)
  setRange(container, 'Draft length, tokens', 16)
  setRange(container, 'Incremental draft and verification cost, target-step units per token', 0.3)
  const gap16 = (N(0.99, 16) + N(0.61, 16)) / 2 - N(0.8, 16)
  text = container.textContent
  assert.ok(text.includes(`+${gap16.toFixed(3)}`), `gap at gap=0.38,K=16 is +${gap16.toFixed(3)}`)
  console.log('PASS Mixture slider states')
  cleanup()
}

// ---------- Roofline ----------
{
  let { container } = render(React.createElement(Roofline))
  // defaults: H100, 70B, N=8, B=1, K=6, L=4096 -> decode 5.3 ms, 190 tokens/s,
  // ridge 295, I 0.99 / 6.56, verify ratio 1.06, 17.5 GB/GPU fits in HBM
  let text = container.textContent
  assert.ok(text.includes('5.3'), 'default decode 5.3 ms shown')
  assert.ok(text.includes('190 tokens/s'), 'default tokens/s 190 shown')
  assert.ok(text.includes('ridge 295'), 'H100 ridge 295 shown')
  assert.ok(text.includes('17.5 GB'), 'fit badge: 17.5 GB of weights per GPU')
  assert.ok(text.includes('β ≈ 0'), 'verification β≈0 note at defaults')
  assert.ok(text.includes('0.99'), 'decode intensity 0.99 shown')
  assert.ok(text.includes('6.56'), 'verification intensity 6.56 shown')
  assert.ok(text.includes('100.0% of peak'), 'probe at ridge reads 100% of peak')
  assert.ok(container.querySelector('svg[role="img"]'), 'roofline svg present')

  // physical feasibility: one GPU cannot hold the 70B weights
  setRange(container, 'GPU count, tensor-parallel', 1)
  text = container.textContent
  assert.ok(text.includes('exceeds physical GPU HBM'), '70B on one GPU flagged as not fitting')
  assert.ok(text.includes('140 GB'), '140 GB per GPU shown when N=1')
  setRange(container, 'GPU count, tensor-parallel', 8)

  // context length drives KV re-reads: 32K pushes verification to 1.43x a decode step
  fireEvent.change(container.querySelector('select[aria-label="Context length"]'), { target: { value: '32768' } })
  text = container.textContent
  assert.ok(text.includes('1.43'), 'verify ratio 1.43 at 32K context')
  assert.ok(text.includes('β ≈ 0.07'), 'beta ~ 0.07 at 32K context')
  fireEvent.change(container.querySelector('select[aria-label="Context length"]'), { target: { value: '4096' } })

  setRange(container, 'Batch size, sequences', 16)
  text = container.textContent
  assert.ok(text.includes('2656'), 'tokens/s 2656 at batch 16')
  assert.ok(text.includes('13.9'), 'decode intensity 13.9 at batch 16')
  assert.ok(text.includes('4.7%'), 'decode utilization 4.7% at batch 16')

  setRange(container, 'Batch size, sequences', 1)
  fireEvent.change(container.querySelector('select[aria-label="Model size"]'), { target: { value: '7b' } })
  text = container.textContent
  assert.ok(text.includes('0.54'), '7B decode 0.54 ms shown')

  fireEvent.change(container.querySelector('select[aria-label="Model size"]'), { target: { value: '70b' } })
  fireEvent.change(container.querySelector('select[aria-label="GPU"]'), { target: { value: 'a100' } })
  text = container.textContent
  assert.ok(text.includes('ridge 156'), 'A100 ridge 156 shown')
  assert.ok(text.includes('8.8'), 'A100 70B decode 8.8 ms shown')

  // drag the probe to the middle of the PLOT area (viewBox x = L + plotW/2 =
  // 52 + 554/2 = 329): I = 10^1.5 = 31.6. The mapping must respect the chart's
  // left/right margins, so the full-SVG midpoint (x = 310) would NOT hit 31.6.
  const svg = container.querySelector('svg[role="img"]')
  svg.getBoundingClientRect = () => ({ left: 0, width: 620, right: 620, top: 0, height: 330, bottom: 330 })
  const overlay = svg.querySelector('rect[data-probe="true"]')
  assert.ok(overlay, 'probe overlay present')
  fireEvent.pointerDown(overlay, { clientX: 329, pointerId: 1 })
  fireEvent.pointerMove(overlay, { clientX: 329 })
  text = container.textContent
  assert.ok(text.includes('31.6'), 'probe drag readout 31.6 shown')
  console.log('PASS Roofline slider states')
  cleanup()
}

if (failures > 0) {
  console.error(`${failures} assertion failures`)
  process.exit(1)
}
console.log('ALL INTERACTION TESTS PASSED')

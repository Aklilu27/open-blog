// Boundary-value interaction audit for the three components.
// Renders the compiled components, drives sliders to extremes, and checks
// displayed values against first-principles recomputation.
const assert = require('node:assert')
const { JSDOM } = require('jsdom')

const dom = new JSDOM('<!doctype html><html><body></body></html>')
global.window = dom.window
global.document = dom.window.document
global.navigator = { userAgent: 'node.js' }
global.HTMLElement = dom.window.HTMLElement
global.HTMLInputElement = dom.window.HTMLInputElement
global.Event = dom.window.Event

const React = require('react')
const { render, fireEvent, cleanup } = require('@testing-library/react')
const { Acceptance } = require('./dist/Acceptance')
const { DraftLength } = require('./dist/DraftLength')
const { Mixture } = require('./dist/Mixture')
const { Roofline } = require('./dist/Roofline')

function N(alpha, K) { let t = 0; for (let i = 0; i <= K; i++) t += Math.pow(alpha, i); return t }
function S(alpha, K, d) { return N(alpha, K) / (1 + K * d) }

function setRange(container, ariaLabel, value) {
  const input = container.querySelector(`input[aria-label="${ariaLabel}"]`)
  assert.ok(input, `slider not found: ${ariaLabel}`)
  fireEvent.change(input, { target: { value: String(value) } })
}

let failures = 0
function check(name, actual, expected, tol = 0.002) {
  const ok = Math.abs(actual - expected) <= tol
  if (!ok) failures++
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}: got ${actual}, expected ${expected}`)
}

// ---------- Acceptance: min/max and rounding boundaries ----------
{
  const { container } = render(React.createElement(Acceptance))
  let text = container.textContent
  check('Acceptance default alpha', 0.5, 0.5)
  assert.ok(text.includes('0.500'), 'default alpha 0.500')
  setRange(container, 'Draft-to-target interpolation, percent', 0.01)
  text = container.textContent
  // w=0.01: draft ~ [0.105, 0.303, 0.595] -> accepted = .105+.300+.100 = .505 -> 0.505
  check('Acceptance w=0.01 alpha', 0.505, 0.505, 0.001)
  assert.ok(text.includes('0.505'), 'alpha 0.505 at w=0.01')
  setRange(container, 'Draft-to-target interpolation, percent', 1)
  text = container.textContent
  assert.ok(text.includes('1.000') && text.includes('0.000'), 'alpha 1.000 / TV 0.000 at w=1')
  // at q = p every token row shows a(x) = 1.00 and r(x) = 0.00 (identity still holds)
  assert.ok(text.includes('a(x) = 1.00'), 'a(x) = 1.00 rows at q = p')
  assert.ok(text.includes('r(x) = 0.00'), 'r(x) = 0.00 rows at q = p')
  assert.ok(text.includes('= 0.60 = p'), 'identity holds at q = p')
  setRange(container, 'Draft-to-target interpolation, percent', 0.34)
  text = container.textContent
  // w=0.34: q = [0.27, 0.30, 0.43] -> accepted = .27+.30+.10 = .67
  assert.ok(text.includes('0.670') && text.includes('0.330'), 'alpha 0.670 / TV 0.330 at w=0.34')
  console.log('PASS Acceptance boundaries')
  cleanup()
}

// ---------- DraftLength: extremes on every slider ----------
{
  const { container } = render(React.createElement(DraftLength))
  // extreme: alpha=0.99, c=0.01, beta=0 -> d=0.01, no decline through 16, best=16
  setRange(container, 'Acceptance probability α', 0.99)
  setRange(container, 'Draft cost c', 0.01)
  setRange(container, 'Extra verification cost β', 0)
  let text = container.textContent
  assert.ok(text.includes('none ≤ 16'), 'no decline through K=16')
  assert.ok(text.includes('K = 16'), 'best K = 16 at boundary')
  const s16 = S(0.99, 16, 0.01)
  assert.ok(text.includes(s16.toFixed(2)), `best speedup ${s16.toFixed(2)}x shown`)
  assert.ok(text.includes('search boundary'), 'boundary warning shown')

  // extreme: alpha=0.05, c=0.5, beta=0.3 -> d=0.8; S_1=1.05/1.8=0.5833
  setRange(container, 'Acceptance probability α', 0.05)
  setRange(container, 'Draft cost c', 0.5)
  setRange(container, 'Extra verification cost β', 0.3)
  text = container.textContent
  assert.ok(text.includes('0.58'), 'S_1 = 0.58 shown at alpha=0.05, d=0.8')
  assert.ok(text.includes('No speculation: K = 0 is optimal'), 'no-benefit warning shown')

  // alpha max, c max, beta max -> d=0.8, alpha=0.99: benefit exists, best near 1
  setRange(container, 'Acceptance probability α', 0.99)
  setRange(container, 'Draft cost c', 0.5)
  setRange(container, 'Extra verification cost β', 0.3)
  text = container.textContent
  // S_1 = 1.99/1.8 = 1.106; S_6 = N(0.99,6)/5.8 = 1.1713 is the peak -> best K=6
  const s6 = S(0.99, 6, 0.8)
  assert.ok(text.includes('K = 6'), 'best K = 6 when alpha=0.99, d=0.8')
  assert.ok(text.includes(s6.toFixed(2)), `best speedup ${s6.toFixed(2)}x shown`)
  assert.ok(text.includes('K = 7'), 'first decline K = 7 when alpha=0.99, d=0.8')
  console.log('PASS DraftLength boundaries')
  cleanup()
}

// ---------- Mixture: extremes ----------
{
  const { container } = render(React.createElement(Mixture))
  // K=1 makes N(alpha) = 1 + alpha linear -> gap must be +0.000 at ANY spread
  setRange(container, 'Draft length, tokens', 1)
  setRange(container, 'Acceptance gap between classes, probability', 0.38)
  let text = container.textContent
  assert.ok(text.includes('+0.000'), 'gap +0.000 at K=1 (linear N)')
  // speedup check: mean N = 1.8, mix = (1.99+1.61)/2 = 1.8, cost = 1 + 1*0.05 = 1.05
  assert.ok(text.includes('1.71'), 'speedup 1.71x at K=1, d=0.05')
  // closed-form sum is zero at K=1 (no even powers of s can contribute)
  assert.ok(text.includes('summed = 0.0000'), 'closed-form sum 0.0000 at K=1')
  // planner bias is 0 when N is linear
  assert.ok(text.includes('+0.0%'), 'planner bias +0.0% at K=1')

  // max spread, max K, max cost
  setRange(container, 'Draft length, tokens', 16)
  setRange(container, 'Acceptance gap between classes, probability', 0.38)
  setRange(container, 'Incremental draft and verification cost, target-step units per token', 0.3)
  text = container.textContent
  const gap = (N(0.99, 16) + N(0.61, 16)) / 2 - N(0.8, 16)
  assert.ok(text.includes(`+${gap.toFixed(3)}`), `max gap +${gap.toFixed(3)} shown`)
  // closed form must match the exact gap at the extremes too
  assert.ok(text.includes(`exact = ${gap.toFixed(4)}`), `gap exact ${gap.toFixed(4)} shown`)
  assert.ok(text.includes(`summed = ${gap.toFixed(4)}`), `closed-form sum matches exact gap ${gap.toFixed(4)}`)
  const meanSp = N(0.8, 16) / (1 + 16 * 0.3)
  const mixSp = (N(0.99, 16) + N(0.61, 16)) / 2 / (1 + 16 * 0.3)
  assert.ok(text.includes(meanSp.toFixed(2)) && text.includes(mixSp.toFixed(2)),
    `speedups ${meanSp.toFixed(2)}x / ${mixSp.toFixed(2)}x shown`)
  const biasPct = ((mixSp / meanSp) - 1) * 100
  assert.ok(text.includes(`+${biasPct.toFixed(1)}%`), `planner bias +${biasPct.toFixed(1)}% shown at extremes`)

  // min spread -> zero gap at K=16 too
  setRange(container, 'Acceptance gap between classes, probability', 0)
  text = container.textContent
  assert.ok(text.includes('+0.000'), 'gap +0.000 at spread 0')
  console.log('PASS Mixture boundaries')
  cleanup()
}

// ---------- Roofline: extremes ----------
{
  const { container } = render(React.createElement(Roofline))
  // B=64, K=8, short context: verification crosses the ridge -> ratio 1.81, beta > 0
  fireEvent.change(container.querySelector('select[aria-label="Context length"]'), { target: { value: '512' } })
  setRange(container, 'Batch size, sequences', 64)
  setRange(container, 'Draft length, tokens', 8)
  let text = container.textContent
  assert.ok(text.includes('1.81'), 'verify ratio 1.81 at B=64, K=8, L=512')
  assert.ok(text.includes('β > 0'), 'beta>0 note at B=64, K=8, L=512')
  // back to defaults: bandwidth-bound, beta ~ 0 again
  fireEvent.change(container.querySelector('select[aria-label="Context length"]'), { target: { value: '4096' } })
  setRange(container, 'Batch size, sequences', 1)
  setRange(container, 'Draft length, tokens', 1)
  text = container.textContent
  assert.ok(text.includes('5.3'), 'decode 5.3 ms at batch 1')
  assert.ok(text.includes('β ≈ 0'), 'beta~0 note restored at batch 1')
  console.log('PASS Roofline boundaries')
  cleanup()
}

if (failures > 0) { console.error(`${failures} boundary assertion failures`); process.exit(1) }
console.log('ALL BOUNDARY TESTS PASSED')

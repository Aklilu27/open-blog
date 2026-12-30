'use client'

import { useMemo, useState } from 'react'

function expectedTokens(alpha: number, k: number) {
  let total = 0
  for (let i = 0; i <= k; i++) total += Math.pow(alpha, i)
  return total
}

function binomial(n: number, k: number) {
  let result = 1
  for (let i = 1; i <= k; i++) result = (result * (n - k + i)) / i
  return result
}

export function Mixture() {
  const [spread, setSpread] = useState(0.15)
  const [draftLength, setDraftLength] = useState(8)
  const [incrementalCost, setIncrementalCost] = useState(0.05)

  const meanAlpha = 0.8
  const highAlpha = meanAlpha + spread
  const lowAlpha = meanAlpha - spread

  const values = useMemo(() => {
    const meanTokens = expectedTokens(meanAlpha, draftLength)
    const easyTokens = expectedTokens(highAlpha, draftLength)
    const hardTokens = expectedTokens(lowAlpha, draftLength)
    const mixtureTokens = (easyTokens + hardTokens) / 2
    const roundCost = 1 + draftLength * incrementalCost
    // N″(ᾱ) = Σ i(i−1)ᾱ^(i−2): the curvature that drives the Jensen gap.
    let curvature = 0
    for (let i = 2; i <= draftLength; i++) curvature += i * (i - 1) * Math.pow(meanAlpha, i - 2)
    // Exact gap closed form: Σ_{m even, m≥2} s^m · Σ_{i=m}^K C(i, m) ᾱ^(i−m).
    let gapClosedForm = 0
    for (let m = 2; m <= draftLength; m += 2) {
      let inner = 0
      for (let i = m; i <= draftLength; i++) inner += binomial(i, m) * Math.pow(meanAlpha, i - m)
      gapClosedForm += Math.pow(spread, m) * inner
    }
    const leadingTerm = 0.5 * curvature * spread * spread
    return {
      meanTokens,
      easyTokens,
      hardTokens,
      mixtureTokens,
      meanSpeedup: meanTokens / roundCost,
      mixtureSpeedup: mixtureTokens / roundCost,
      gap: mixtureTokens - meanTokens,
      gapClosedForm,
      leadingTerm,
      curvature,
      roundCost,
      // S_K = N_K / D_K shares N_K's convexity when both classes pay the same
      // cost, so the mean-α planner understates modeled speedup by the same gap.
      biasPct: ((mixtureTokens - meanTokens) / meanTokens) * 100,
    }
  }, [meanAlpha, highAlpha, lowAlpha, draftLength, incrementalCost])

  const maxTokens = draftLength + 1

  const bar = (
    label: string,
    value: number,
    color: string,
    sublabel: string
  ) => (
    <div className="mb-4">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="text-ink-700 dark:text-ink-200">{label}</span>
        <span className="font-mono font-semibold text-ink-800 dark:text-ink-100">{value.toFixed(3)} tokens</span>
      </div>
      <div className="mt-1 flex items-center justify-between gap-3 text-xs text-ink-400 dark:text-ink-500">
        <span>{sublabel}</span>
        <span className="font-mono">{((value / maxTokens) * 100).toFixed(0)}% of K+1</span>
      </div>
      <div className="mt-1 h-3.5 overflow-hidden rounded bg-ink-100 dark:bg-ink-800">
        <div className={`h-full rounded ${color}`} style={{ width: `${(value / maxTokens) * 100}%` }} />
      </div>
    </div>
  )

  return (
    <div className="my-8 rounded-xl border border-ink-200 bg-white p-6 dark:border-ink-700 dark:bg-ink-900">
      <h3 className="mt-0 mb-1 text-base font-semibold">Why the mean acceptance rate hides workload variation</h3>
      <p className="mb-4 text-sm text-ink-500 dark:text-ink-400">
        Half of rounds are easy (high α), half hard (low α), both with the same mean of 0.80 and the same draft
        length and cost. Because expected tokens per round is convex in α, averaging α first underestimates the
        true expected token count — a Jensen&rsquo;s inequality gap.
      </p>

      {/* Controls */}
      <div className="mb-4">
        <label className="mb-1 flex justify-between text-sm font-medium">
          <span>Spread around mean α = 0.80</span>
          <span className="font-mono text-teal-600 dark:text-teal-400">±{spread.toFixed(2)} probability</span>
        </label>
        <input
          aria-label="Acceptance-rate spread around the mean, probability"
          type="range"
          min={0}
          max={0.19}
          step={0.01}
          value={spread}
          onChange={(event) => setSpread(Number(event.target.value))}
          className="w-full accent-teal-500"
        />
      </div>
      <div className="mb-4">
        <label className="mb-1 flex justify-between text-sm font-medium">
          <span>Draft length K</span>
          <span className="font-mono text-teal-600 dark:text-teal-400">{draftLength} tokens</span>
        </label>
        <input
          aria-label="Draft length, tokens"
          type="range"
          min={1}
          max={16}
          step={1}
          value={draftLength}
          onChange={(event) => setDraftLength(Number(event.target.value))}
          className="w-full accent-teal-500"
        />
      </div>
      <div className="mb-5">
        <label className="mb-1 flex justify-between text-sm font-medium">
          <span>Incremental cost c + β</span>
          <span className="font-mono text-teal-600 dark:text-teal-400">{incrementalCost.toFixed(2)} target-step units/token</span>
        </label>
        <input
          aria-label="Incremental draft and verification cost, target-step units per token"
          type="range"
          min={0.01}
          max={0.3}
          step={0.01}
          value={incrementalCost}
          onChange={(event) => setIncrementalCost(Number(event.target.value))}
          className="w-full accent-teal-500"
        />
      </div>

      {/* Class readout */}
      <div className="mb-5 flex flex-wrap gap-2">
        <span className="rounded-lg bg-teal-50 px-3 py-1.5 font-mono text-xs font-semibold text-teal-700 dark:bg-teal-950/30 dark:text-teal-300">
          easy α = {highAlpha.toFixed(2)}
        </span>
        <span className="rounded-lg bg-violet-50 px-3 py-1.5 font-mono text-xs font-semibold text-violet-700 dark:bg-violet-950/30 dark:text-violet-300">
          hard α = {lowAlpha.toFixed(2)}
        </span>
        <span className="rounded-lg bg-ink-100 px-3 py-1.5 font-mono text-xs font-semibold text-ink-600 dark:bg-ink-800 dark:text-ink-300">
          mean α = {meanAlpha.toFixed(2)}
        </span>
        <span className="rounded-lg bg-ink-100 px-3 py-1.5 font-mono text-xs font-semibold text-ink-600 dark:bg-ink-800 dark:text-ink-300">
          round cost = {values.roundCost.toFixed(2)} units
        </span>
      </div>

      {/* Expected tokens comparison */}
      {bar(
        'Estimate from the mean α: N(E[α])',
        values.meanTokens,
        'bg-ink-400 dark:bg-ink-500',
        'what a single global acceptance number predicts'
      )}
      {bar(
        'Average of easy and hard rounds: E[N(α)]',
        values.mixtureTokens,
        'bg-amber-500',
        `easy ${values.easyTokens.toFixed(3)} · hard ${values.hardTokens.toFixed(3)}`
      )}

      {/* Speedup comparison */}
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Mean-based modeled speedup</div>
          <div className="font-mono text-lg font-semibold text-ink-700 dark:text-ink-200">{values.meanSpeedup.toFixed(2)}×</div>
        </div>
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Mixture modeled speedup</div>
          <div className="font-mono text-lg font-semibold text-amber-600 dark:text-amber-400">{values.mixtureSpeedup.toFixed(2)}×</div>
        </div>
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Jensen gap E[N] − N(E[α])</div>
          <div className="font-mono text-lg font-semibold text-violet-600 dark:text-violet-400">+{values.gap.toFixed(3)} tokens</div>
        </div>
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Planner bias in modeled speedup</div>
          <div className="font-mono text-lg font-semibold text-teal-600 dark:text-teal-400">+{values.biasPct.toFixed(1)}%</div>
        </div>
      </div>

      {/* Gap decomposition */}
      <div className="mt-4 rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
        <div className="text-xs text-ink-500 dark:text-ink-400">
          Gap closed form: E[N] − N(E[α]) = Σ<sub>m even</sub> s<sup>m</sup> · Σ<sub>i=m</sub><sup>K</sup> C(i, m)·ᾱ<sup>i−m</sup>
        </div>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 font-mono text-sm text-ink-700 dark:text-ink-200">
          <span>exact = {values.gap.toFixed(4)}</span>
          <span>summed = {values.gapClosedForm.toFixed(4)}</span>
          <span className="text-teal-600 dark:text-teal-400">leading ½N″(ᾱ)s² = {values.leadingTerm.toFixed(4)}</span>
        </div>
        <div className="mt-1 text-xs text-ink-500 dark:text-ink-400">
          Curvature N″(ᾱ) = {values.curvature.toFixed(3)} here. The leading term is quadratic in the spread:
          even a small ±s in acceptance costs a proportional s² in hidden expected tokens.
        </div>
      </div>

      {/* Convexity plot */}
      <div className="mt-4">
        <svg
          role="img"
          aria-label="Expected tokens N(alpha) as a convex function of acceptance alpha, with the chord between the easy and hard classes above the curve at the mean"
          viewBox="0 0 360 210"
          className="w-full"
        >
          {(() => {
            const W = 360
            const H = 210
            const L = 42
            const R = 10
            const T = 14
            const B = 30
            const xLo = Math.max(0, lowAlpha - 0.12)
            const xHi = Math.min(1, highAlpha + 0.12)
            const xFor = (a: number) => L + ((a - xLo) / (xHi - xLo)) * (W - L - R)
            const yFor = (v: number) => T + (1 - v / maxTokens) * (H - T - B)
            const samples = 60
            const curve = [] as string[]
            for (let i = 0; i <= samples; i++) {
              const a = xLo + ((xHi - xLo) * i) / samples
              curve.push(`${xFor(a)},${yFor(expectedTokens(a, draftLength))}`)
            }
            const yLo = yFor(Math.max(0.02, values.hardTokens))
            const yHi = yFor(Math.min(maxTokens - 0.02, values.easyTokens))
            const yMean = yFor(values.meanTokens)
            const yMix = yFor(values.mixtureTokens)
            return (
              <g>
                <line x1={L} x2={W - R} y1={yFor(0)} y2={yFor(0)} stroke="#9aa3ae" strokeWidth="1" />
                <line x1={L} x2={L} y1={T} y2={H - B} stroke="#9aa3ae" strokeWidth="1" />
                <text x={L} y={yFor(0) + 12} fontSize="9" fill="#6b7280">0</text>
                <text x={L} y={T + 8} fontSize="9" fill="#6b7280">{maxTokens}</text>
                <text x={W - R} y={H - 4} textAnchor="end" fontSize="9" fill="#6b7280">α →</text>
                <text x={L} y={H - 18} fontSize="9" fill="#6b7280">N(α) tokens</text>
                {/* the convex curve */}
                <polyline points={curve.join(' ')} fill="none" stroke="#4d555f" strokeWidth="2" />
                {/* chord between the two classes */}
                <line x1={xFor(lowAlpha)} x2={xFor(highAlpha)} y1={yLo} y2={yHi} stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="4 3" />
                {/* class points */}
                <circle cx={xFor(lowAlpha)} cy={yLo} r="4" fill="#8b5cf6" />
                <text x={xFor(lowAlpha)} y={yLo + 16} textAnchor="middle" fontSize="9" fill="#7c3aed">α_l = {lowAlpha.toFixed(2)}</text>
                <circle cx={xFor(highAlpha)} cy={yHi} r="4" fill="#14b8a6" />
                <text x={xFor(highAlpha)} y={yHi - 8} textAnchor="middle" fontSize="9" fill="#0f766e">α_h = {highAlpha.toFixed(2)}</text>
                {/* gap bracket: chord midpoint sits above the curve at the mean */}
                <line x1={xFor(meanAlpha)} x2={xFor(meanAlpha)} y1={yMean} y2={yMix} stroke="#8b5cf6" strokeWidth="2" />
                <circle cx={xFor(meanAlpha)} cy={yMean} r="4" fill="#4d555f" />
                <text x={xFor(meanAlpha)} y={yMean + 16} textAnchor="middle" fontSize="9" fill="#4d555f">N(E[α]) = {values.meanTokens.toFixed(2)}</text>
                <circle cx={xFor(meanAlpha)} cy={yMix} r="4" fill="#f59e0b" />
                <text x={xFor(meanAlpha)} y={yMix - 8} textAnchor="middle" fontSize="9" fill="#b45309">E[N(α)] = {values.mixtureTokens.toFixed(2)}</text>
              </g>
            )
          })()}
        </svg>
        <div className="mt-1 text-xs text-ink-500 dark:text-ink-400">
          The amber chord connects the easy and hard classes; at the mean α its midpoint (E[N]) sits above the
          curve (N(E[α])) by the Jensen gap — the violet bracket. At spread 0 the two points coincide.
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
        Takeaway: N(α) = Σ α<sup>i</sup> is convex in α because N&Prime;(α) = Σ i(i−1)α<sup>i−2</sup> ≥ 0, so
        Jensen&rsquo;s inequality gives E[N(α)] ≥ N(E[α]) — planning with the mean acceptance underestimates
        expected tokens whenever acceptance varies, and the gap grows with K. At spread 0 the two bars coincide.
        The exact gap expands in even powers of the spread, with leading term ½N&Prime;(ᾱ)s². Because both classes
        pay the same cost D<sub>K</sub> = 1 + K(c+β), the modeled speedup S<sub>K</sub> = N<sub>K</sub>/D<sub>K</sub>{' '}
        inherits the same convexity: the mean-α planner understates modeled speedup by{' '}
        {values.biasPct.toFixed(1)}% at these settings — log acceptance by request class instead of a single
        global number. Both speedups use the identical-cost assumption of Section 4; real easy and hard requests
        may differ in cost as well.
      </p>
    </div>
  )
}

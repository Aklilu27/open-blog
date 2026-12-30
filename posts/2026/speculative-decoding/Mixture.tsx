'use client'

import { useMemo, useState } from 'react'

function expectedTokens(alpha: number, k: number) {
  let total = 0
  for (let i = 0; i <= k; i++) total += Math.pow(alpha, i)
  return total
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
    return {
      meanTokens,
      easyTokens,
      hardTokens,
      mixtureTokens,
      meanSpeedup: meanTokens / roundCost,
      mixtureSpeedup: mixtureTokens / roundCost,
      gap: mixtureTokens - meanTokens,
      roundCost,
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
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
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
      </div>

      <p className="mt-4 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
        Takeaway: N(α) = Σ α<sup>i</sup> is convex in α because N&Prime;(α) = Σ i(i−1)α<sup>i−2</sup> ≥ 0, so
        Jensen&rsquo;s inequality gives E[N(α)] ≥ N(E[α]) — planning with the mean acceptance underestimates
        expected tokens whenever acceptance varies, and the gap grows with K. At spread 0 the two bars coincide.
        Both speedups use the identical-cost assumption of Section 4; real easy and hard requests may differ in
        cost as well.
      </p>
    </div>
  )
}

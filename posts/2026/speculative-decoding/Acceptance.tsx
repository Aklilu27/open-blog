'use client'

import { useState } from 'react'

const TOKENS = ['A', 'B', 'C']
const TARGET = [0.6, 0.3, 0.1]
const INITIAL_DRAFT = [0.1, 0.3, 0.6]

export function Acceptance() {
  const [weight, setWeight] = useState(0)

  // Interpolate from a deliberately different draft distribution toward p.
  const draft = INITIAL_DRAFT.map((value, i) => (1 - weight) * value + weight * TARGET[i])
  const accepted = TARGET.map((p, i) => Math.min(p, draft[i]))
  const correction = TARGET.map((p, i) => Math.max(0, p - draft[i]))
  const alpha = accepted.reduce((sum, value) => sum + value, 0)
  const totalVariation = 1 - alpha
  const outputMass = alpha + correction.reduce((sum, value) => sum + value, 0)

  return (
    <div className="my-8 rounded-xl border border-ink-200 bg-white p-6 dark:border-ink-700 dark:bg-ink-900">
      <h3 className="mt-0 mb-1 text-base font-semibold">How distribution overlap controls acceptance</h3>
      <p className="mb-4 text-sm text-ink-500 dark:text-ink-400">
        The target distribution p is fixed. Move the draft q toward p: the teal accepted mass grows,
        the violet correction mass shrinks, and their sum per token never changes.
      </p>

      {/* Control */}
      <div className="mb-5">
        <label htmlFor="acceptance-interpolation" className="mb-1 flex justify-between text-sm font-medium">
          <span>Draft&ndash;to&ndash;target interpolation</span>
          <span className="font-mono text-teal-600 dark:text-teal-400">{Math.round(weight * 100)}%</span>
        </label>
        <input
          id="acceptance-interpolation"
          aria-label="Draft-to-target interpolation, percent"
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={weight}
          onChange={(event) => setWeight(Number(event.target.value))}
          className="w-full accent-teal-500"
        />
        <div className="mt-1 flex justify-between text-xs text-ink-400 dark:text-ink-500">
          <span>draft q ≠ p</span>
          <span>q = p</span>
        </div>
      </div>

      {/* Per-token reconstruction bars */}
      <div className="mb-4 space-y-3">
        {TOKENS.map((token, i) => {
          const q = draft[i]
          const p = TARGET[i]
          const acceptanceRatio = q > 0 ? Math.min(1, p / q) : 1
          const residual = 1 - alpha > 1e-12 ? Math.max(0, p - q) / (1 - alpha) : 0
          const identity = q * acceptanceRatio + (1 - alpha) * residual
          return (
            <div key={token}>
              <div className="grid grid-cols-[2rem_3rem_1fr_5rem] items-center gap-3 text-sm">
                <span className="font-semibold text-ink-800 dark:text-ink-100">{token}</span>
                <span className="font-mono text-xs text-ink-500 dark:text-ink-400">q = {q.toFixed(2)}</span>
                <div
                  className="h-7 overflow-hidden rounded-md bg-ink-100 dark:bg-ink-800"
                  role="img"
                  aria-label={`Token ${token}: accepted mass ${accepted[i].toFixed(3)}, correction mass ${correction[i].toFixed(3)}, target probability ${TARGET[i].toFixed(3)}`}
                >
                  <div className="flex h-full w-full">
                    <div
                      className="flex h-full items-center justify-center bg-teal-500 text-[10px] font-semibold text-white"
                      style={{ width: `${(accepted[i] / TARGET[i]) * 100}%` }}
                      title={`accepted mass ${accepted[i].toFixed(3)}`}
                    >
                      {accepted[i] > 0.07 ? accepted[i].toFixed(2) : ''}
                    </div>
                    <div
                      className="flex h-full items-center justify-center bg-violet-500 text-[10px] font-semibold text-white"
                      style={{ width: `${(correction[i] / TARGET[i]) * 100}%` }}
                      title={`correction mass ${correction[i].toFixed(3)}`}
                    >
                      {correction[i] > 0.07 ? correction[i].toFixed(2) : ''}
                    </div>
                  </div>
                </div>
                <span className="text-right font-mono text-xs text-ink-700 dark:text-ink-200">p = {TARGET[i].toFixed(2)}</span>
              </div>
              <div className="mt-1 grid grid-cols-[2rem_3rem_1fr_5rem] gap-3 font-mono text-[11px] leading-4 text-ink-400 dark:text-ink-500">
                <span />
                <span />
                <span>
                  a(x) = {acceptanceRatio.toFixed(2)} · r(x) = {residual.toFixed(2)} → q·a + (1−α)·r = {identity.toFixed(2)} = p
                </span>
                <span className="text-right" />
              </div>
            </div>
          )
        })}
      </div>

      {/* Legend */}
      <div className="mb-4 flex flex-wrap gap-4 text-xs text-ink-500 dark:text-ink-400">
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-teal-500" />
          accepted: min(p, q)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-violet-500" />
          correction: max(0, p − q)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-ink-300 dark:bg-ink-600" />
          the full bar is p
        </span>
        <span className="font-mono">a(x) = min(1, p/q) · r(x) = (p−q)<sup>+</sup>/(1−α)</span>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Acceptance α = Σ min(p, q)</div>
          <div className="font-mono text-lg font-semibold text-teal-600 dark:text-teal-400">{alpha.toFixed(3)}</div>
        </div>
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Total variation TV(p, q) = 1 − α</div>
          <div className="font-mono text-lg font-semibold text-violet-600 dark:text-violet-400">{totalVariation.toFixed(3)}</div>
        </div>
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Output mass = accepted + corrected</div>
          <div className="font-mono text-lg font-semibold text-ink-700 dark:text-ink-200">{outputMass.toFixed(3)}</div>
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
        Takeaway: the per-token identity q·a(x) + (1−α)·r(x) = p holds for every token, so the output
        distribution is exactly the target — only the speed changes. α = Σ min(p, q) = 1 − TV(p, q) is the
        acceptance you should expect, and it is the overlap of the two distributions, not their argmax agreement.
      </p>
    </div>
  )
}

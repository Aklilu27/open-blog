'use client'

import { useMemo, useState } from 'react'

type Row = {
  k: number
  tokens: number
  cost: number
  speedup: number
  marginal: number
  improves: boolean
}

export function DraftLength() {
  const [alpha, setAlpha] = useState(0.8)
  const [draftCost, setDraftCost] = useState(0.05)
  const [verifyCost, setVerifyCost] = useState(0.02)
  const incrementalCost = draftCost + verifyCost

  const rows = useMemo<Row[]>(() => {
    const result: Row[] = []
    let expectedTokens = 1
    let previousSpeedup = 1
    for (let k = 1; k <= 16; k++) {
      expectedTokens += Math.pow(alpha, k)
      const cost = 1 + k * incrementalCost
      const speedup = expectedTokens / cost
      const marginal = Math.pow(alpha, k) / incrementalCost
      result.push({ k, tokens: expectedTokens, cost, speedup, marginal, improves: marginal > previousSpeedup })
      previousSpeedup = speedup
    }
    return result
  }, [alpha, incrementalCost])

  const best = rows.reduce((current, row) => (row.speedup > current.speedup ? row : current))
  const firstDecline = rows.find((row) => !row.improves)
  const bestAtBoundary = best.k === 16
  const speedupBeforeBest = best.k > 1 ? rows[best.k - 2].speedup : 1

  const slider = (
    label: string,
    value: number,
    min: number,
    max: number,
    step: number,
    setValue: (value: number) => void,
    unit: string
  ) => (
    <div className="mb-4">
      <label className="mb-1 flex justify-between text-sm font-medium">
        <span>{label}</span>
        <span className="font-mono text-teal-600 dark:text-teal-400">
          {value.toFixed(2)} {unit}
        </span>
      </label>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => setValue(Number(event.target.value))}
        className="w-full accent-teal-500"
      />
    </div>
  )

  return (
    <div className="my-8 rounded-xl border border-ink-200 bg-white p-6 dark:border-ink-700 dark:bg-ink-900">
      <h3 className="mt-0 mb-1 text-base font-semibold">Find the useful draft length</h3>
      <p className="mb-4 text-sm text-ink-500 dark:text-ink-400">
        Analytical cost model, not measured GPU performance. A target verification pass costs 1 unit; each draft
        token adds c (drafting) plus β (verification). Add draft position K only while the marginal return
        α<sup>K</sup>/(c + β) exceeds the speedup already achieved.
      </p>

      {slider('Acceptance probability α', alpha, 0.05, 0.99, 0.01, setAlpha, 'probability')}
      {slider('Draft cost c', draftCost, 0.01, 0.5, 0.01, setDraftCost, 'target-step units/token')}
      {slider('Extra verification cost β', verifyCost, 0, 0.3, 0.01, setVerifyCost, 'target-step units/token')}

      {/* Summary cards */}
      <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Best tested draft length</div>
          <div className="font-mono text-lg font-semibold text-amber-600 dark:text-amber-400">K = {best.k}</div>
        </div>
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Best modeled speedup</div>
          <div className="font-mono text-lg font-semibold text-ink-700 dark:text-ink-200">{best.speedup.toFixed(2)}×</div>
        </div>
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Incremental cost c + β</div>
          <div className="font-mono text-lg font-semibold text-ink-700 dark:text-ink-200">{incrementalCost.toFixed(2)}</div>
        </div>
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">First non-improving length</div>
          <div className="font-mono text-lg font-semibold text-violet-600 dark:text-violet-400">
            {firstDecline ? `K = ${firstDecline.k}` : 'none ≤ 16'}
          </div>
        </div>
      </div>

      {/* Modeled speedup per draft length */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-xs font-mono">
          <thead>
            <tr className="border-b border-ink-100 text-left text-ink-400 dark:border-ink-800 dark:text-ink-500">
              <th className="py-2 pr-2 font-medium">K</th>
              <th className="py-2 pr-2 font-medium">N_K tokens</th>
              <th className="py-2 pr-2 font-medium">D_K cost</th>
              <th className="py-2 pr-2 font-medium">S_K speedup</th>
              <th className="py-2 pr-2 font-medium">α^K/(c+β)</th>
              <th className="py-2 font-medium">Marginal test vs S_K−1</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isBest = row.k === best.k
              const isFirstDecline = firstDecline?.k === row.k
              const rowClass = isBest
                ? 'bg-amber-50 dark:bg-amber-950/20'
                : isFirstDecline
                  ? 'bg-violet-50 dark:bg-violet-950/20'
                  : ''
              return (
                <tr key={row.k} className={`border-b border-ink-50 dark:border-ink-800/50 ${rowClass}`}>
                  <td className="py-1.5 pr-2 font-semibold text-ink-800 dark:text-ink-100">{row.k}</td>
                  <td className="py-1.5 pr-2 text-ink-600 dark:text-ink-300">{row.tokens.toFixed(3)}</td>
                  <td className="py-1.5 pr-2 text-ink-600 dark:text-ink-300">{row.cost.toFixed(2)}</td>
                  <td className="py-1.5 pr-2 font-semibold text-ink-800 dark:text-ink-100">{row.speedup.toFixed(2)}×</td>
                  <td className="py-1.5 pr-2 text-ink-600 dark:text-ink-300">{row.marginal.toFixed(3)}</td>
                  <td className={`py-1.5 ${row.improves ? 'text-teal-600 dark:text-teal-400' : 'text-violet-600 dark:text-violet-400'}`}>
                    {row.improves ? 'add K' : 'stop'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Speedup bars */}
      <div className="mt-4 space-y-1.5">
        {rows.map((row) => {
          const isBest = row.k === best.k
          const isFirstDecline = firstDecline?.k === row.k
          const width = Math.min(100, (row.speedup / Math.max(best.speedup, 1)) * 100)
          const barClass = isBest
            ? 'bg-amber-500'
            : isFirstDecline
              ? 'bg-violet-500'
              : row.improves
                ? 'bg-teal-500'
                : 'bg-ink-300 dark:bg-ink-600'
          return (
            <div key={row.k} className="grid grid-cols-[2.5rem_1fr_3rem] items-center gap-3" aria-hidden="true">
              <span className="text-right font-mono text-xs text-ink-400 dark:text-ink-500">{row.k}</span>
              <div className="h-2 overflow-hidden rounded bg-ink-100 dark:bg-ink-800">
                <div className={`h-full rounded ${barClass}`} style={{ width: `${width}%` }} />
              </div>
              <span className="font-mono text-xs text-ink-500 dark:text-ink-400">{row.speedup.toFixed(2)}×</span>
            </div>
          )
        })}
      </div>

      {/* Speedup curve */}
      <svg viewBox="0 0 340 170" className="mt-4 w-full" role="img" aria-label="Modeled speedup versus draft length: the curve peaks once, at the amber point">
        {(() => {
          const maxY = Math.max(...rows.map((r) => r.speedup)) * 1.1
          const xFor = (k: number) => 30 + ((k - 1) / 15) * 290
          const yFor = (s: number) => 150 - (s / maxY) * 130
          const points = rows.map((r) => `${xFor(r.k)},${yFor(r.speedup)}`).join(' ')
          return (
            <>
              <line x1={30} y1={150} x2={320} y2={150} stroke="currentColor" strokeOpacity={0.25} />
              <line x1={30} y1={150} x2={30} y2={20} stroke="currentColor" strokeOpacity={0.25} />
              {rows.map((r) => (
                <circle
                  key={r.k}
                  cx={xFor(r.k)}
                  cy={yFor(r.speedup)}
                  r={r.k === best.k ? 4.5 : r.k === firstDecline?.k ? 4 : 2.5}
                  fill={r.k === best.k ? '#f59e0b' : r.k === firstDecline?.k ? '#8b5cf6' : '#14b8a6'}
                />
              ))}
              <polyline points={points} fill="none" stroke="#0f766e" strokeWidth={1.5} />
              <text x={320} y={163} textAnchor="end" fontSize={9} fill="currentColor" opacity={0.5}>
                draft length K
              </text>
              <text x={18} y={28} textAnchor="middle" fontSize={9} fill="currentColor" opacity={0.5} transform="rotate(-90 18 28)">
                modeled speedup
              </text>
            </>
          )
        })()}
      </svg>

      {/* Derivation */}
      <details className="mt-4 rounded-lg border border-ink-100 bg-ink-50 p-3 text-sm dark:border-ink-800 dark:bg-ink-800/50">
        <summary className="cursor-pointer select-none font-medium text-ink-700 dark:text-ink-200">
          Where the marginal rule comes from
        </summary>
        <div className="mt-2 space-y-1.5 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
          <p>
            N<sub>K</sub> = N<sub>K−1</sub> + α<sup>K</sup> and D<sub>K</sub> = D<sub>K−1</sub> + (c + β), so S<sub>K</sub> is a
            weighted average of the previous average S<sub>K−1</sub> and the new position's marginal ratio
            α<sup>K</sup>/(c + β):
          </p>
          <p className="font-mono">
            S<sub>K</sub> = (D<sub>K−1</sub>·S<sub>K−1</sub> + (c + β)·α<sup>K</sup>/(c + β)) / (D<sub>K−1</sub> + (c + β))
          </p>
          <p>
            The average rises exactly when the new piece beats the current average: α<sup>K</sup>/(c + β) &gt; S<sub>K−1</sub>.
            Since the next marginal ratio is α times smaller, one failure means every later position fails too — a
            single peak, so stopping at the first non-improving K is safe under constant α and constant cost.
          </p>
        </div>
      </details>

      <p className="mt-4 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
        Takeaway: add draft position K only while α<sup>K</sup>/(c + β) exceeds the previous average S<sub>K−1</sub>;
        under constant α and constant cost the speedup curve peaks once, so you can stop at the first
        non-improving length. {firstDecline
          ? `Here that length is K = ${firstDecline.k} (violet).`
          : 'Speedup still rises through K = 16.'}
        {' '}The best tested length is K = {best.k} (amber), where the marginal {best.marginal.toFixed(3)} still beats
        the previous average S<sub>K−1</sub> = {speedupBeforeBest.toFixed(2)}×
        {firstDecline ? ` — at K = ${firstDecline.k} it has fallen to ${firstDecline.marginal.toFixed(3)}` : ''}.
        {bestAtBoundary ? ' The optimum sits at the search boundary — extend the range before trusting it.' : ''}
        {best.speedup <= 1 ? ' The model predicts no benefit over the baseline; do not speculate under these parameters.' : ''}
      </p>
    </div>
  )
}

import React, { useState } from 'react'

export default function DraftLength() {
  const [a, setA] = useState(0.8)
  const [c, setC] = useState(0.05)
  const [b, setB] = useState(0)
  const rows: { k: number; s: number }[] = []
  let tokens = 1
  for (let k = 1; k <= 16; k++) {
    tokens += Math.pow(a, k)
    rows.push({ k, s: tokens / (1 + k * (c + b)) })
  }
  const best = rows.reduce((m, r) => (r.s > m.s ? r : m))
  const slider = (label: string, v: number, set: (n: number) => void, min: number, max: number) => (
    <label style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
      <span>{label}: <strong>{v.toFixed(2)}</strong></span>
      <input type="range" min={min} max={max} step={0.01} value={v} onChange={(e) => set(Number(e.target.value))} />
    </label>
  )
  return (
    <figure style={{ border: '1px solid rgba(128,128,128,0.35)', borderRadius: 12, padding: 20, margin: '24px 0' }}>
      <div style={{ fontWeight: 700, fontSize: 17, marginBottom: 12 }}>How many tokens should you draft?</div>
      <div style={{ marginBottom: 14 }}>
      {slider('Acceptance rate α (probability)', a, setA, 0.05, 0.99)}
      {slider('Draft cost c (target steps per token)', c, setC, 0.01, 0.5)}
      {slider('Extra verify cost β (target steps per token)', b, setB, 0, 0.2)}
      </div>
      {rows.map((r) => (
        <div key={r.k} style={{ display: 'flex', gap: 8, fontSize: 13, alignItems: 'center' }}>
          <span style={{ width: 48 }}>K = {r.k}</span>
          <div style={{ flex: 1 }}>
            <div style={{ width: `${(100 * r.s) / best.s}%`, height: 10, borderRadius: 5, background: r.k === best.k ? '#e07a1f' : '#7a8aa0' }} />
          </div>
          <span style={{ width: 52 }}>{r.s.toFixed(2)}×</span>
        </div>
      ))}
      <figcaption style={{ marginTop: 12, fontSize: 14, opacity: 0.8 }}>
        Figure 2: Modeled speedup against draft length K. Best here: K = {best.k} at {best.s.toFixed(2)}×
        {best.s <= 1 ? ' (speculation does not pay off)' : ''}. Longer drafts eventually cost more than they return.
      </figcaption>
    </figure>
  )
}

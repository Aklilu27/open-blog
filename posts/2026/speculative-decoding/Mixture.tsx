import React, { useState } from 'react'

const tokens = (a: number, k: number) => {
  let s = 0
  for (let i = 0; i <= k; i++) s += Math.pow(a, i)
  return s
}

export default function Mixture() {
  const [gap, setGap] = useState(0.15)
  const [k, setK] = useState(8)
  const real = (tokens(0.8 + gap, k) + tokens(0.8 - gap, k)) / 2
  const naive = tokens(0.8, k)
  const rows = [
    { name: 'Using the average α', v: naive, color: '#7a8aa0' },
    { name: 'Actual easy/hard mix', v: real, color: '#e07a1f' },
  ]
  return (
    <figure style={{ border: '1px solid rgba(128,128,128,0.35)', borderRadius: 12, padding: 20, margin: '24px 0' }}>
      <div style={{ fontWeight: 700, fontSize: 17, marginBottom: 12 }}>The average can mislead</div>
      <label style={{ display: 'block' }}>
        Spread around α = 0.80 (probability): <strong>{gap.toFixed(2)}</strong>{' '}
        <input type="range" min={0} max={0.19} step={0.01} value={gap} onChange={(e) => setGap(Number(e.target.value))} />
      </label>
      <label style={{ display: 'block', marginBottom: 12 }}>
        Draft length K (tokens): <strong>{k}</strong>{' '}
        <input type="range" min={1} max={16} step={1} value={k} onChange={(e) => setK(Number(e.target.value))} />
      </label>
      {rows.map((r) => (
        <div key={r.name} style={{ marginBottom: 8 }}>
          <div style={{ fontSize: 14 }}>{r.name}: {r.v.toFixed(2)} tokens per round</div>
          <div style={{ width: `${(100 * r.v) / 17}%`, height: 12, borderRadius: 6, background: r.color }} />
        </div>
      ))}
      <figcaption style={{ marginTop: 12, fontSize: 14, opacity: 0.8 }}>
        Figure 3: Half the rounds use α = {(0.8 + gap).toFixed(2)} and half {(0.8 - gap).toFixed(2)}. The average underestimates the mix by {(real - naive).toFixed(2)} tokens.
      </figcaption>
    </figure>
  )
}

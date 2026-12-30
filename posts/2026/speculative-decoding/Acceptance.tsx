import React, { useState } from 'react'

const p = [0.6, 0.3, 0.1]

export default function Acceptance() {
  const [w, setW] = useState(0)
  const start = [0.1, 0.3, 0.6]
  const q = start.map((x, i) => (1 - w) * x + w * p[i])
  const alpha = q.reduce((s, x, i) => s + Math.min(x, p[i]), 0)
  return (
    <figure style={{ border: '1px solid rgba(128,128,128,0.35)', borderRadius: 12, padding: 20, margin: '24px 0' }}>
      <div style={{ fontWeight: 700, fontSize: 17, marginBottom: 12 }}>A better draft is accepted more often</div>
      <label>
        Draft training progress toward target (%): <strong>{Math.round(w * 100)}</strong>{' '}
        <input type="range" min={0} max={1} step={0.01} value={w} onChange={(e) => setW(Number(e.target.value))} />
      </label>
      <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', textAlign: 'right', marginTop: 12 }}>
        <thead>
          <tr><th>Token</th><th>Draft q</th><th>Accepted</th><th>From correction</th><th>Output (= p)</th></tr>
        </thead>
        <tbody>
          {p.map((pi, i) => {
            const kept = Math.min(pi, q[i])
            return (
              <tr key={i}>
                <td>{'ABC'[i]}</td>
                <td>{q[i].toFixed(2)}</td>
                <td>{kept.toFixed(2)}</td>
                <td>{(pi - kept).toFixed(2)}</td>
                <td>{pi.toFixed(2)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
      </div>
      <figcaption style={{ marginTop: 12, fontSize: 14, opacity: 0.8 }}>
        Figure 1: Acceptance rate α = {alpha.toFixed(2)}. A better draft raises α, while the output column never changes.
      </figcaption>
    </figure>
  )
}

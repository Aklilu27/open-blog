'use client'

import { useMemo, useRef, useState } from 'react'

// Published fp16 (dense, no sparsity) specifications used in Section 6:
//   H100 SXM5: 989 TFLOP/s, 3.35 TB/s HBM3, 80 GB  ->  ridge = 989/3.35 ~ 295 FLOP/byte
//   A100 SXM 80GB: 312 TFLOP/s, 2.0 TB/s, 80 GB    ->  ridge = 312/2.0 = 156 FLOP/byte
const GPUS = [
  { id: 'h100', name: 'H100 SXM5', peak: 989e12, bw: 3.35e12, memoryBytes: 80e9 },
  { id: 'a100', name: 'A100 SXM 80GB', peak: 312e12, bw: 2.0e12, memoryBytes: 80e9 },
]

// fp16 weight bytes per token-position and per-token KV bytes, matching the
// model classes in the article's H100 worked example (Mistral-7B-class and
// Llama-3-70B-class KV sizes). With N-way tensor parallelism each GPU holds
// 1/N of the weights and, when N divides kvHeads, 1/N of the KV heads.
const MODELS = [
  {
    id: '7b',
    name: '7B parameters (14 GB fp16)',
    weightBytes: 14e9,
    kvBytes: 131072,
    kvHeads: 8,
    draftWeightBytes: 0,
    draftKvBytes: 0,
    draftLabel: 'no separate draft modeled',
  },
  {
    id: '70b',
    name: '70B parameters (140 GB fp16)',
    weightBytes: 140e9,
    kvBytes: 327680,
    kvHeads: 8,
    draftWeightBytes: 14e9,
    draftKvBytes: 131072,
    draftLabel: '7B draft (14 GB fp16)',
  },
]

const MEMORY_SAFETY_MARGIN = 0.1 // 10% HBM reserve for runtime/fragmentation
const BASE_WORKSPACE_BYTES = 2e9 // conservative static activation/workspace estimate per GPU

const CONTEXTS = [
  { id: 512, name: '512' },
  { id: 1024, name: '1K' },
  { id: 2048, name: '2K' },
  { id: 4096, name: '4K' },
  { id: 8192, name: '8K' },
  { id: 16384, name: '16K' },
  { id: 32768, name: '32K' },
]

const LOG_X_MIN = -1 // 0.1 FLOP/byte
const LOG_X_MAX = 4 // 10,000 FLOP/byte
const LOG_Y_MIN = 11 // 1e11 FLOP/s = 0.1 TFLOP/s
const LOG_Y_MAX = 15 // 1e15 FLOP/s = 1,000 TFLOP/s

function throughput(gpu: { peak: number; bw: number }, intensity: number) {
  return Math.min(gpu.peak, gpu.bw * intensity)
}

function fmtIntensity(v: number) {
  if (v >= 100) return v.toFixed(0)
  if (v >= 10) return v.toFixed(1)
  return v.toFixed(2)
}

function fmtTflops(t: number) {
  const tflops = t / 1e12
  if (tflops >= 100) return tflops.toFixed(0)
  if (tflops >= 10) return tflops.toFixed(1)
  return tflops.toFixed(2)
}

function fmtMs(seconds: number) {
  const ms = seconds * 1000
  return ms >= 1 ? ms.toFixed(1) : ms.toFixed(2)
}

function fmtGB(bytes: number) {
  const gb = bytes / 1e9
  if (gb >= 1) return `${gb >= 100 ? Math.round(gb) : Math.round(gb * 10) / 10} GB`
  return `${Math.round(gb * 1000)} MB`
}

export function Roofline() {
  const [gpuId, setGpuId] = useState('h100')
  const [modelId, setModelId] = useState('70b')
  const [gpuCount, setGpuCount] = useState(8)
  const [batch, setBatch] = useState(1)
  const [draftLength, setDraftLength] = useState(6)
  const [context, setContext] = useState(4096)
  const [probe, setProbe] = useState(GPUS[0].peak / GPUS[0].bw)
  const [dragging, setDragging] = useState(false)
  const svgRef = useRef<SVGSVGElement | null>(null)

  const gpu = GPUS.find((g) => g.id === gpuId)!
  const model = MODELS.find((m) => m.id === modelId)!
  const ridge = gpu.peak / gpu.bw
  const positions = draftLength + 1

  const values = useMemo(() => {
    // Tensor parallelism: each GPU holds 1/N of the weights and (ideally) 1/N
    // of the KV heads. FLOPs and bytes below are PER GPU; every GPU works in
    // parallel. Linear-layer FLOPs only: 2 * P * tokens per GPU.
    const weightsPerGpu = model.weightBytes / gpuCount
    const kvPerGpu = model.kvBytes / gpuCount
    const kvHeadsValid = model.kvHeads % gpuCount === 0

    // Memory budget per GPU (target + optional draft + KV + workspace + margin)
    const targetKvPerGpu = batch * context * kvPerGpu
    const draftWeightsPerGpu = model.draftWeightBytes / gpuCount
    const draftKvPerGpu = (batch * context * model.draftKvBytes) / gpuCount
    const workspacePerGpu = BASE_WORKSPACE_BYTES
    const totalEstimatedMemory =
      weightsPerGpu + targetKvPerGpu + draftWeightsPerGpu + draftKvPerGpu + workspacePerGpu
    const usableMemoryBytes = gpu.memoryBytes * (1 - MEMORY_SAFETY_MARGIN)
    const weightsFit = weightsPerGpu <= gpu.memoryBytes
    const totalFits = totalEstimatedMemory <= usableMemoryBytes
    const fitsRawHbm = totalEstimatedMemory <= gpu.memoryBytes

    // Decode: batch B generates one new token per sequence. Each sequence's
    // attention re-reads the KV entries of its whole existing context L.
    const decodeFlops = (model.weightBytes * batch) / gpuCount
    const decodeKvBytes = batch * context * kvPerGpu
    const decodeBytes = weightsPerGpu + decodeKvBytes
    const idec = decodeFlops / decodeBytes
    const thrDec = throughput(gpu, idec)
    const tDec = Math.max(decodeFlops / gpu.peak, decodeBytes / gpu.bw)

    // Verification: one batched forward over B sequences x (K+1) positions.
    // Position j reads L + j - 1 cached KV entries, so the KV re-read totals
    // (K+1)·L + K·(K+1)/2 entries per sequence.
    const verifyKvPositions = positions * context + (draftLength * positions) / 2
    const verifyKvBytes = batch * verifyKvPositions * kvPerGpu
    const verifyBytes = weightsPerGpu + verifyKvBytes
    const verifyFlops = (model.weightBytes * batch * positions) / gpuCount
    const iver = verifyFlops / verifyBytes
    const thrVer = throughput(gpu, iver)
    const tVer = Math.max(verifyFlops / gpu.peak, verifyBytes / gpu.bw)

    const ratio = tVer / tDec
    return {
      weightsPerGpu,
      kvPerGpu,
      targetKvPerGpu,
      draftWeightsPerGpu,
      draftKvPerGpu,
      workspacePerGpu,
      totalEstimatedMemory,
      usableMemoryBytes,
      weightsFit,
      totalFits,
      fitsRawHbm,
      kvHeadsValid,
      idec,
      iver,
      thrDec,
      thrVer,
      tDec,
      tVer,
      utilDec: thrDec / gpu.peak,
      utilVer: thrVer / gpu.peak,
      tokensPerSec: batch / tDec,
      ratio,
      beta: (ratio - 1) / draftLength,
      decodeKvBytes,
      verifyKvBytes,
      verifyComputeBound: verifyFlops / gpu.peak >= verifyBytes / gpu.bw,
    }
  }, [gpu, model, gpuCount, batch, positions, context])

  const thrProbe = throughput(gpu, probe)
  const utilProbe = thrProbe / gpu.peak

  // Plot geometry (log-log). Declared before the drag handlers so the probe
  // mapping can use the plot area rather than the full SVG width.
  const W = 620
  const H = 330
  const L = 52
  const R = 14
  const T = 16
  const B = 36
  const plotW = W - L - R
  const plotH = H - T - B
  const xFor = (v: number) => L + ((Math.log10(v) - LOG_X_MIN) / (LOG_X_MAX - LOG_X_MIN)) * plotW
  const yFor = (t: number) => T + ((LOG_Y_MAX - Math.log10(t)) / (LOG_Y_MAX - LOG_Y_MIN)) * plotH

  const intensityFromClientX = (clientX: number) => {
    if (!Number.isFinite(clientX)) return probe
    const rect = svgRef.current?.getBoundingClientRect()
    const width = rect && rect.width > 0 ? rect.width : 1
    // Convert the pointer to viewBox coordinates, then clamp into the plot
    // area: the chart has left and right margins (L and R), so mapping over
    // the full SVG width would skew the crosshair.
    const vx = ((clientX - (rect?.left ?? 0)) / width) * W
    const rel = Math.min(1, Math.max(0, (vx - L) / plotW))
    return Math.pow(10, LOG_X_MIN + rel * (LOG_X_MAX - LOG_X_MIN))
  }

  const onPointerDown = (event: React.PointerEvent<SVGRectElement>) => {
    setDragging(true)
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    setProbe(intensityFromClientX(event.clientX))
  }
  const onPointerMove = (event: React.PointerEvent<SVGRectElement>) => {
    if (dragging) setProbe(intensityFromClientX(event.clientX))
  }

  // Plot geometry (log-log).
  const xTicks = [0.1, 1, 10, 100, 1000, 10000]
  const yTicks = [1e11, 1e12, 1e13, 1e14, 1e15]
  const yTickLabel = (t: number) => (t === 1e11 ? '0.1' : t === 1e12 ? '1' : t === 1e13 ? '10' : t === 1e14 ? '100' : '1000')

  // Roofline: slope 1 (bandwidth) up to the ridge, then the compute plateau.
  const rooflinePoints = [
    [xFor(Math.pow(10, LOG_X_MIN)), yFor(gpu.bw * Math.pow(10, LOG_X_MIN))],
    [xFor(ridge), yFor(gpu.peak)],
    [xFor(Math.pow(10, LOG_X_MAX)), yFor(gpu.peak)],
  ]

  return (
    <div className="my-8 rounded-xl border border-ink-200 bg-white p-6 dark:border-ink-700 dark:bg-ink-900">
      <h3 className="mt-0 mb-1 text-base font-semibold">Target-model decode vs. verification on the GPU roofline</h3>
      <p className="mb-4 text-sm text-ink-500 dark:text-ink-400">
        Simplified linear-layer roofline (2&middot;P&middot;tokens FLOPs; attention FLOPs excluded while KV-cache reads
        are included). Attainable throughput is min(peak, W&middot;I) per GPU under tensor parallelism. This chart
        compares target decode against target verification (the &beta; term) &mdash; not end-to-end speculative
        speedup, since draft-model execution cost (<em>c</em>), all-reduce, and launch overhead are excluded.
      </p>

      {/* Controls */}
      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="roofline-gpu" className="mb-1 flex justify-between text-sm font-medium">
            <span>GPU</span>
            <span className="font-mono text-teal-600 dark:text-teal-400">{gpu.name}</span>
          </label>
          <select
            id="roofline-gpu"
            aria-label="GPU"
            value={gpuId}
            onChange={(event) => {
              const next = GPUS.find((g) => g.id === event.target.value)!
              setGpuId(next.id)
              setProbe(next.peak / next.bw)
            }}
            className="w-full rounded-md border border-ink-200 bg-white px-2 py-1.5 text-sm dark:border-ink-700 dark:bg-ink-900"
          >
            {GPUS.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({fmtTflops(g.peak)} TFLOP/s fp16, {g.bw / 1e12} TB/s, {g.memoryBytes / 1e9} GB)
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="roofline-model" className="mb-1 flex justify-between text-sm font-medium">
            <span>Model</span>
            <span className="font-mono text-teal-600 dark:text-teal-400">{model.weightBytes / 1e9} GB fp16</span>
          </label>
          <select
            id="roofline-model"
            aria-label="Model size"
            value={modelId}
            onChange={(event) => setModelId(event.target.value)}
            className="w-full rounded-md border border-ink-200 bg-white px-2 py-1.5 text-sm dark:border-ink-700 dark:bg-ink-900"
          >
            {MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="roofline-gpu-count" className="mb-1 flex justify-between text-sm font-medium">
            <span>GPU count (tensor parallel)</span>
            <span className="font-mono text-teal-600 dark:text-teal-400">{gpuCount} GPUs</span>
          </label>
          <input
            id="roofline-gpu-count"
            aria-label="GPU count, tensor-parallel"
            type="range"
            min={1}
            max={16}
            step={1}
            value={gpuCount}
            onChange={(event) => setGpuCount(Number(event.target.value))}
            className="w-full accent-teal-500"
          />
        </div>
        <div>
          <label htmlFor="roofline-context" className="mb-1 flex justify-between text-sm font-medium">
            <span>Context length L</span>
            <span className="font-mono text-teal-600 dark:text-teal-400">{context} tokens</span>
          </label>
          <select
            id="roofline-context"
            aria-label="Context length"
            value={context}
            onChange={(event) => setContext(Number(event.target.value))}
            className="w-full rounded-md border border-ink-200 bg-white px-2 py-1.5 text-sm dark:border-ink-700 dark:bg-ink-900"
          >
            {CONTEXTS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.id} tokens)
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="roofline-batch" className="mb-1 flex justify-between text-sm font-medium">
            <span>Batch size B</span>
            <span className="font-mono text-teal-600 dark:text-teal-400">{batch} sequences</span>
          </label>
          <input
            id="roofline-batch"
            aria-label="Batch size, sequences"
            type="range"
            min={1}
            max={64}
            step={1}
            value={batch}
            onChange={(event) => setBatch(Number(event.target.value))}
            className="w-full accent-teal-500"
          />
        </div>
        <div>
          <label htmlFor="roofline-draft-length" className="mb-1 flex justify-between text-sm font-medium">
            <span>Draft length K</span>
            <span className="font-mono text-teal-600 dark:text-teal-400">{draftLength} positions</span>
          </label>
          <input
            id="roofline-draft-length"
            aria-label="Draft length, tokens"
            type="range"
            min={1}
            max={8}
            step={1}
            value={draftLength}
            onChange={(event) => setDraftLength(Number(event.target.value))}
            className="w-full accent-teal-500"
          />
        </div>
      </div>

      {/* Physical feasibility: full per-GPU memory budget */}
      <div className="mb-3 rounded-lg border border-ink-100 bg-ink-50 p-3 text-xs font-mono dark:border-ink-800 dark:bg-ink-800/50">
        <div className={values.weightsFit ? 'text-teal-600 dark:text-teal-400' : 'text-red-600 dark:text-red-400'}>
          {values.weightsFit ? '✓' : '✗'} Target weights fit: {fmtGB(values.weightsPerGpu)} / {fmtGB(gpu.memoryBytes)} HBM per GPU
        </div>
        <div className={`mt-1 ${values.totalFits ? 'text-teal-600 dark:text-teal-400' : 'text-red-600 dark:text-red-400'}`}>
          {values.totalFits ? '✓' : '⚠'} Total est. memory: {fmtGB(values.totalEstimatedMemory)} / {fmtGB(values.usableMemoryBytes)} usable ({fmtGB(gpu.memoryBytes)} minus {Math.round(MEMORY_SAFETY_MARGIN * 100)}% safety margin)
        </div>
        <div className="mt-1 text-ink-500 dark:text-ink-400">
          Breakdown per GPU: target weights {fmtGB(values.weightsPerGpu)} + target KV {fmtGB(values.targetKvPerGpu)} +
          draft weights {fmtGB(values.draftWeightsPerGpu)} + draft KV {fmtGB(values.draftKvPerGpu)} + workspace {fmtGB(values.workspacePerGpu)} ({model.draftLabel})
        </div>
        {!values.totalFits && (
          <div className="mt-1.5 font-sans text-red-600 dark:text-red-400">
            {values.fitsRawHbm
              ? 'Warning: estimated memory leaves less than the 10% safety margin — reduce batch, context, or raise GPU count.'
              : 'Warning: estimated memory exceeds physical GPU HBM — this configuration will OOM.'}
          </div>
        )}
        {!values.kvHeadsValid && (
          <div className="mt-1.5 font-sans text-amber-700 dark:text-amber-400">
            Warning: {gpuCount} GPUs does not evenly divide {model.kvHeads} KV heads; per-GPU KV sharding below is idealized (real TP setups replicate KV heads or use uneven splits).
          </div>
        )}
      </div>

      {/* Plot */}
      <svg
        ref={svgRef}
        role="img"
        aria-label="GPU roofline plot with decode and verification operating points"
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none select-none"
        onPointerUp={() => setDragging(false)}
        onPointerLeave={() => setDragging(false)}
      >
        {yTicks.map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={yFor(t)} y2={yFor(t)} stroke="currentColor" className="text-ink-200 dark:text-ink-800" strokeWidth="1" />
            <text x={L - 6} y={yFor(t) + 3} textAnchor="end" fontSize="9" className="fill-ink-400 dark:fill-ink-500">
              {yTickLabel(t)}
            </text>
          </g>
        ))}
        {xTicks.map((v) => (
          <g key={v}>
            <line x1={xFor(v)} x2={xFor(v)} y1={T} y2={H - B} stroke="currentColor" className="text-ink-200 dark:text-ink-800" strokeWidth="1" />
            <text x={xFor(v)} y={H - B + 14} textAnchor="middle" fontSize="9" className="fill-ink-400 dark:fill-ink-500">
              {v}
            </text>
          </g>
        ))}
        {/* Ridge */}
        <line x1={xFor(ridge)} x2={xFor(ridge)} y1={yFor(gpu.peak)} y2={H - B} stroke="#8b5cf6" strokeWidth="1" strokeDasharray="5 4" />
        <text x={xFor(ridge)} y={yFor(gpu.peak) - 6} textAnchor="middle" fontSize="9" fill="#8b5cf6">
          ridge {ridge.toFixed(0)}
        </text>
        {/* Roofline */}
        <polyline
          points={rooflinePoints.map(([x, y]) => `${x},${y}`).join(' ')}
          fill="none"
          stroke="#0f766e"
          strokeWidth="2"
        />
        {/* Decode and verification points */}
        <circle cx={xFor(values.idec)} cy={yFor(values.thrDec)} r="5" fill="#f59e0b" />
        <text x={xFor(values.idec)} y={yFor(values.thrDec) - 8} textAnchor="middle" fontSize="9" fill="#b45309">
          decode
        </text>
        <circle cx={xFor(values.iver)} cy={yFor(values.thrVer)} r="5" fill="#8b5cf6" />
        <text x={xFor(values.iver)} y={yFor(values.thrVer) + 15} textAnchor="middle" fontSize="9" fill="#7c3aed">
          verify K+1
        </text>
        {/* Draggable probe */}
        <line x1={xFor(probe)} x2={xFor(probe)} y1={T} y2={H - B} stroke="#14b8a6" strokeWidth="1" strokeDasharray="3 3" />
        <line x1={L} x2={W - R} y1={yFor(thrProbe)} y2={yFor(thrProbe)} stroke="#14b8a6" strokeWidth="1" strokeDasharray="3 3" />
        <circle cx={xFor(probe)} cy={yFor(thrProbe)} r="5" fill="#14b8a6" />
        <text x={L} y={H - 8} fontSize="9" className="fill-ink-400 dark:fill-ink-500">
          Attainable throughput per GPU (TFLOP/s, log scale)
        </text>
        <text
          x={L + plotW / 2}
          y={H - 2}
          textAnchor="middle"
          fontSize="9"
          className="fill-ink-400 dark:fill-ink-500"
        >
          Arithmetic intensity (FLOP per byte, log scale)
        </text>
        <rect
          data-probe="true"
          x={L}
          y={T}
          width={plotW}
          height={plotH}
          fill="transparent"
          className="cursor-ew-resize"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
        />
      </svg>
      <p className="mt-1 text-xs font-mono text-teal-600 dark:text-teal-400">
        Probe: I = {fmtIntensity(probe)} FLOP/byte &rarr; {fmtTflops(thrProbe)} TFLOP/s ({(utilProbe * 100).toFixed(1)}%
        of peak)
      </p>

      {/* Readouts */}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Decode step (batch {batch}, {gpuCount} GPUs)</div>
          <div className="mt-1 font-mono text-sm text-ink-700 dark:text-ink-200">
            I &asymp; {fmtIntensity(values.idec)} FLOP/byte
          </div>
          <div className="font-mono text-sm text-ink-700 dark:text-ink-200">
            {fmtTflops(values.thrDec)} TFLOP/s = {(values.utilDec * 100).toFixed(1)}% of peak
          </div>
          <div className="font-mono text-sm text-ink-700 dark:text-ink-200">
            {fmtMs(values.tDec)} ms &rarr; {values.tokensPerSec.toFixed(0)} tokens/s
          </div>
          <div className="font-mono text-xs text-ink-500 dark:text-ink-400">
            {fmtGB(values.weightsPerGpu)} weights + {fmtGB(values.decodeKvBytes)} KV re-reads per GPU
          </div>
        </div>
        <div className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-800/50">
          <div className="text-xs text-ink-500 dark:text-ink-400">Verification pass ({positions} positions per sequence)</div>
          <div className="mt-1 font-mono text-sm text-ink-700 dark:text-ink-200">
            I &asymp; {fmtIntensity(values.iver)} FLOP/byte
          </div>
          <div className="font-mono text-sm text-ink-700 dark:text-ink-200">
            {fmtTflops(values.thrVer)} TFLOP/s = {(values.utilVer * 100).toFixed(1)}% of peak
          </div>
          <div className="font-mono text-sm text-ink-700 dark:text-ink-200">
            {fmtMs(values.tVer)} ms &rarr; {values.ratio.toFixed(2)}&times; the decode step (&beta; &asymp; {values.beta.toFixed(2)})
          </div>
          <div className="font-mono text-xs text-ink-500 dark:text-ink-400">
            {fmtGB(values.weightsPerGpu)} weights + {fmtGB(values.verifyKvBytes)} KV re-reads per GPU
          </div>
        </div>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-ink-500 dark:text-ink-400">
        {values.ratio < 1.1 ? (
          <>
            The verification pass costs &asymp; {values.ratio.toFixed(2)} decode steps (&beta; &asymp; 0): the same{' '}
            {fmtGB(values.weightsPerGpu)} of weights per GPU is streamed once for all {positions} positions, and KV
            re-reads at this context length add little. The decode point sits {Math.round(ridge / values.idec)}&times;
            left of the ridge, so speculative decoding&rsquo;s currency is memory traffic, not FLOPs &mdash; and the
            draft&rsquo;s own per-token weight bytes are its <em>c</em> in Section 4.
          </>
        ) : values.verifyComputeBound ? (
          <>
            At this batch &times; (K+1) the verification pass has crossed the ridge and costs {values.ratio.toFixed(2)}
            &times; a decode step: verification no longer rides for free, which is exactly the &beta; &gt; 0 term of
            Section 4&rsquo;s cost model.
          </>
        ) : (
          <>
            KV-cache re-reads now dominate: verifying {positions} positions reads {fmtGB(values.verifyKvBytes)} of
            cached K/V per GPU ({positions}&times; the context), pushing the pass to {values.ratio.toFixed(2)}
            &times; a decode step (&beta; &asymp; {values.beta.toFixed(2)}) even though it stays below the ridge.
            Shorten the context or batch harder and &beta; returns toward 0.
          </>
        )}
      </p>
    </div>
  )
}

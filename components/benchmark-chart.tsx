"use client"

// Canvas renderer adapted from Boring Software Inc.'s Tripwire project (MIT):
// https://github.com/Boring-Software-Inc/tripwire
import { useEffect, useMemo, useRef, useState } from "react"
import {
  formatAxisTick,
  formatElapsedSec,
  formatMetricValue,
  type BenchMetricUnit,
} from "@/lib/benchmark"

export type ChartColor = "indigo" | "sky" | "emerald" | "green" | "blue" | "purple" | "pink" | "orange" | "red" | "grey"
type ChartRow = Record<string, unknown> & { time: number; timeLabel: string }
type ChartConfig = Record<string, { label?: string; color: ChartColor }>

const PALETTE: Record<ChartColor, [number, number, number]> = {
  indigo: [129, 140, 248],
  sky: [56, 189, 248],
  emerald: [52, 211, 153],
  green: [40, 210, 110],
  blue: [53, 143, 243],
  purple: [168, 85, 247],
  pink: [240, 90, 190],
  orange: [255, 150, 50],
  red: [240, 70, 70],
  grey: [92, 92, 100],
}

const BAYER = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
].map((row) => row.map((value) => (value + 0.5) / 16))

// Neutral bright dot — never leaks ASTRO amber into BRAND UI surfaces.
const MARKER_COLOR: [number, number, number] = [250, 250, 250]

const rgb = ([r, g, b]: [number, number, number], alpha = 1) =>
  `rgba(${r},${g},${b},${alpha})`

/** a series colour as CSS, for UI that sits beside the chart */
export const chartColor = (color: ChartColor) => rgb(PALETTE[color])

function computeNiceScale(rawMax: number, unit: BenchMetricUnit): { max: number; ticks: number[] } {
  const safeMax = Math.max(rawMax, unit === "ms" ? 0.5 : 1)

  if (unit === "memory" && safeMax >= 1024) {
    const maxGb = safeMax / 1024
    const gbSteps = [0.5, 1, 2, 5, 10, 20, 25]
    const stepGb = gbSteps.find((s) => Math.ceil(maxGb / s) <= 6) ?? Math.ceil(maxGb / 5)
    const count = Math.max(2, Math.ceil(maxGb / stepGb))
    const max = count * stepGb * 1024
    const ticks = Array.from({ length: count + 1 }, (_, i) => i * stepGb * 1024)
    return { max, ticks }
  }

  const rawStep = safeMax / 5
  const mag = 10 ** Math.floor(Math.log10(rawStep))
  const norm = rawStep / mag
  const step = Number(((norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 5 ? 5 : 10) * mag).toPrecision(6))
  const count = Math.max(2, Math.ceil(safeMax / step))
  const max = Number((count * step).toPrecision(6))
  const ticks = Array.from({ length: count + 1 }, (_, i) => Number((i * step).toPrecision(6)))
  return { max, ticks }
}

export function BenchmarkChart({
  data,
  config,
  unit = "memory",
  focusKey = null,
  markerTime,
  markerLabel,
  ariaLabel = "Benchmark metric over time. Full values follow in the table.",
}: {
  data: ChartRow[]
  config: ChartConfig
  unit?: BenchMetricUnit
  focusKey?: string | null
  markerTime?: number
  markerLabel?: string
  ariaLabel?: string
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const hasAnimatedRef = useRef(false)
  const entranceStartedRef = useRef<number | null>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)
  const [starTick, setStarTick] = useState(0)
  const keys = useMemo(() => Object.keys(config), [config])
  const effectiveFocusKey = focusKey && keys.includes(focusKey) ? focusKey : null

  const { max, ticks: yTicks } = useMemo(() => {
    let peak = unit === "ms" ? 0.5 : 1
    for (const row of data) {
      for (const key of keys) {
        const point = row[key]
        if (typeof point === "number" && Number.isFinite(point)) {
          peak = Math.max(peak, point)
        }
      }
    }
    return computeNiceScale(peak, unit)
  }, [data, keys, unit])

  const markerFraction = useMemo(() => {
    if (markerTime == null || data.length < 2) return null
    const denom = Math.max(1, data.length - 1)
    for (let i = 1; i < data.length; i += 1) {
      const prev = data[i - 1].time
      const curr = data[i].time
      if (markerTime >= prev && markerTime <= curr) {
        const seg = curr > prev ? (markerTime - prev) / (curr - prev) : 0
        return (i - 1 + seg) / denom
      }
    }
    return null
  }, [data, markerTime])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const observer = new ResizeObserver(([entry]) => {
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (hoverIndex == null) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return
    const timer = window.setInterval(() => setStarTick((tick) => tick + 1), 100)
    return () => window.clearInterval(timer)
  }, [hoverIndex])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !size.width || !size.height || data.length < 2) return

    const columns = Math.min(520, Math.max(8, Math.round(size.width / 2)))
    const rows = Math.min(200, Math.max(8, Math.round(size.height / 2)))
    if (canvas.width !== columns) canvas.width = columns
    if (canvas.height !== rows) canvas.height = rows
    const context = canvas.getContext("2d")
    if (!context) return

    const topPadding = (16 * rows) / size.height
    const bottomPadding = (28 * rows) / size.height
    const plotBottom = Math.max(topPadding + 1, rows - bottomPadding)
    const plotHeight = plotBottom - topPadding
    const started = entranceStartedRef.current ?? performance.now()
    entranceStartedRef.current ??= started
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const animateEntrance = !hasAnimatedRef.current && !reduced
    const denom = Math.max(1, data.length - 1)
    const skirtHeight = Math.min(10, Math.max(4, Math.round(rows * 0.055)))
    let frame = 0

    const pointAt = (key: string, x: number) => {
      const position = (x / Math.max(columns - 1, 1)) * denom
      const left = Math.floor(position)
      const mix = position - left
      const a = Number(data[left]?.[key] ?? 0)
      const b = Number(data[Math.min(left + 1, data.length - 1)]?.[key] ?? a)
      return a + (b - a) * mix
    }

    const draw = (now: number) => {
      context.clearRect(0, 0, columns, rows)
      const progress = animateEntrance ? Math.min(1, (now - started) / 650) : 1
      const eased = progress < 0.5
        ? 4 * progress ** 3
        : 1 - (-2 * progress + 2) ** 3 / 2
      const reveal = Math.ceil(eased * columns)

      keys.forEach((key, layer) => {
        const color = PALETTE[config[key]?.color ?? "grey"]
        const dim = effectiveFocusKey && effectiveFocusKey !== key ? 0.2 : 1
        const sparse = layer * 0.14

        for (let x = 0; x < reveal; x += 1) {
          const value = Math.max(0, Math.min(max, pointAt(key, x)))
          const top = Math.min(Math.floor(plotBottom - 1), Math.round(topPadding + (1 - value / max) * plotHeight))
          const floor = Math.min(Math.floor(plotBottom), top + skirtHeight)
          const depth = Math.max(1, floor - top)

          for (let y = top; y < floor; y += 1) {
            const density = 1 - (y - top) / depth
            const lit = density > BAYER[y & 3][x & 3] + sparse
            const alpha = (lit ? 0.3 + density * 0.7 : (0.3 + density * 0.7) * 0.4) * dim
            context.fillStyle = rgb(color, alpha)
            context.fillRect(x, y, 1, 1)
          }

          context.fillStyle = rgb(color, 0.85 * dim)
          context.fillRect(x, top, 1, 1)
        }

        const stars = Math.max(4, Math.round(columns / 14))
        for (let index = 0; index < stars; index += 1) {
          const seed = index * 67 + 13 + layer * 131
          const x = Math.round(((seed % data.length) / denom) * (columns - 1))
          if (x >= reveal) continue
          const value = Math.max(0, Math.min(max, pointAt(key, x)))
          const top = Math.min(Math.floor(plotBottom - 1), Math.round(topPadding + (1 - value / max) * plotHeight))
          const depth = ((seed * 53 + 7) % 100) / 100
          const y = Math.min(Math.floor(plotBottom - 1), Math.round(top + depth * skirtHeight))
          const wink = (Math.sin((starTick + seed) * 0.35) + 1) / 2
          if (wink < 0.55) continue
          context.fillStyle = rgb(color, wink * 0.85 * dim)
          context.fillRect(x, y, 1, 1)
          if (wink > 0.9) {
            if (x > 0) context.fillRect(x - 1, y, 1, 1)
            if (x + 1 < columns) context.fillRect(x + 1, y, 1, 1)
            if (y > topPadding) context.fillRect(x, y - 1, 1, 1)
            if (y + 1 < plotBottom) context.fillRect(x, y + 1, 1, 1)
          }
        }

        if (hoverIndex != null && data[hoverIndex]) {
          const x = Math.round((hoverIndex / denom) * (columns - 1))
          const value = Math.max(0, Math.min(max, Number(data[hoverIndex]?.[key] ?? 0)))
          const y = Math.min(Math.floor(plotBottom - 1), Math.round(topPadding + (1 - value / max) * plotHeight))
          context.fillStyle = rgb(MARKER_COLOR, dim)
          context.beginPath()
          context.arc(x, y, 1.5, 0, Math.PI * 2)
          context.fill()
        }
      })

      if (progress < 1) frame = requestAnimationFrame(draw)
      else hasAnimatedRef.current = true
    }

    frame = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(frame)
  }, [config, data, effectiveFocusKey, hoverIndex, keys, max, size, starTick])

  const denom = Math.max(1, data.length - 1)
  const tickStep = Math.max(1, Math.ceil(denom / (size.width < 500 ? 3 : 6)))
  const xTicks = data.flatMap((row, index) =>
    index === 0 || index === data.length - 1 ||
    (index % tickStep === 0 && index < data.length - 1 - tickStep / 2)
      ? [{ row, index }] : []
  )

  const sortedHoverKeys = useMemo(() => {
    if (hoverIndex == null || !data[hoverIndex]) return keys
    return [...keys].sort(
      (a, b) => Number(data[hoverIndex][b] ?? 0) - Number(data[hoverIndex][a] ?? 0)
    )
  }, [data, hoverIndex, keys])

  const tooltipPos = useMemo(() => {
    if (hoverIndex == null || !data[hoverIndex] || size.width <= 0 || size.height <= 0) return null
    const tooltipW = 184
    const tooltipH = 38 + sortedHoverKeys.length * 20
    const px = (hoverIndex / denom) * size.width
    const flipLeft = px + 14 + tooltipW > size.width - 8
    const left = Math.max(8, Math.min(size.width - tooltipW - 8, flipLeft ? px - tooltipW - 14 : px + 14))
    const peak = keys.length ? Math.max(...keys.map((key) => Number(data[hoverIndex]?.[key] ?? 0))) : 0
    const curveY = 16 + (1 - Math.min(max, Math.max(0, peak)) / max) * Math.max(0, size.height - 44)
    const top = Math.max(8, Math.min(Math.max(8, size.height - 28 - tooltipH), curveY - tooltipH / 2))
    return { left, top }
  }, [data, denom, hoverIndex, keys, max, size.height, size.width, sortedHoverKeys.length])

  return (
    <div className="flex h-full min-h-0 flex-col pl-16">
      <div
        ref={hostRef}
        className="relative min-h-0 flex-1"
        onPointerMove={(event) => {
          if (data.length === 0) return
          const rect = event.currentTarget.getBoundingClientRect()
          if (rect.width <= 0) return
          const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width))
          setHoverIndex(Math.round(ratio * denom))
        }}
        onPointerLeave={() => setHoverIndex(null)}
        onPointerDown={(event) => {
          if (event.pointerType === "touch") {
            setHoverIndex((curr) => (curr == null ? 0 : null))
          }
        }}
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-4 bottom-7 flex flex-col justify-between">
          {[...yTicks].reverse().map((tick) => (
            <div key={tick} className="relative border-t border-white/[0.07]">
              <span className="absolute top-0 -left-16 w-14 -translate-y-1/2 pr-2 text-right font-mono text-[10px] tabular-nums text-[var(--text-dim)] sm:text-[11px]">
                {formatAxisTick(tick, unit)}
              </span>
            </div>
          ))}
        </div>

        {markerFraction != null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-4 bottom-7 border-l border-dashed border-[var(--brand-indigo)]/40"
            style={{ left: `${markerFraction * 100}%` }}
          >
            {markerLabel && (
              <span className="absolute -top-4 left-1.5 whitespace-nowrap font-mono text-[9px] tracking-[0.12em] text-[var(--brand-indigo)] uppercase">
                {markerLabel}
              </span>
            )}
          </div>
        )}

        <canvas
          ref={canvasRef}
          role="img"
          aria-label={ariaLabel}
          className="pointer-events-none absolute inset-0 size-full"
          style={{ imageRendering: "pixelated" }}
        />

        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-4 font-mono text-[11px] text-[var(--text-dim)]">
          {xTicks.map(({ row, index }) => (
            <span key={row.time} className="absolute whitespace-nowrap" style={{
              left: `${(index / denom) * 100}%`,
              transform: index === 0 ? undefined : index === data.length - 1 ? "translateX(-100%)" : "translateX(-50%)",
            }}>{formatElapsedSec(row.time)}</span>
          ))}
        </div>

        {hoverIndex != null && data[hoverIndex] && tooltipPos && (
          <div
            className="pointer-events-none absolute z-10 w-[184px] rounded-lg border border-white/10 bg-[var(--space-deep)]/95 p-3 font-mono text-[10px] shadow-xl backdrop-blur-sm"
            style={{ left: tooltipPos.left, top: tooltipPos.top }}
          >
            <div className="mb-2 text-[var(--text-bright)]">{data[hoverIndex].timeLabel}</div>
            {sortedHoverKeys.map((key) => (
              <div key={key} className="flex items-center gap-2 py-0.5">
                <span className="size-2 shrink-0 rounded-sm" style={{ backgroundColor: rgb(PALETTE[config[key].color]) }} />
                <span className="truncate text-[var(--text-dim)]">{config[key].label ?? key}</span>
                <span className="ml-auto pl-2 tabular-nums text-[var(--text-bright)]">
                  {formatMetricValue(Number(data[hoverIndex][key]), unit)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <table className="sr-only">
        <caption>{ariaLabel}</caption>
        <thead><tr><th scope="col">Time</th>{keys.map((key) => <th key={key} scope="col">{config[key].label ?? key}</th>)}</tr></thead>
        <tbody>{data.map((row) => <tr key={row.time}><th scope="row">{row.timeLabel}</th>{keys.map((key) => <td key={key}>{formatMetricValue(Number(row[key]), unit)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  )
}

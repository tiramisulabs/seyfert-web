// Shared benchmark formatting and summary helpers so the home page,
// stage demos, and /benchmark always quote the exact same numbers.

export type BenchMetricUnit = "memory" | "percent" | "ms";

export interface Bench288Dataset {
    library: string;
    name: string;
    version: string;
    runtime: "node" | "bun";
    cacheProfile?: "minimal" | "parity";
    bootTimeSec: number;
    guildsCached: number;
    eventsSent: number;
    crashedWorkers: number;
    resumes: number;
    zombies: number;
    steadyMedian: {
        pss: number;
        rss: number;
        heapUsed: number;
        cpu: number;
        lagP99: number;
    };
    bootPeak: {
        pss: number;
        rss: number;
        cpu: number;
        lagP99: number;
    };
    timeSec: number[];
    pss: number[];
    rss: number[];
    heapUsed: number[];
    cpu: number[];
    lagP99: number[];
}

/** median of a numeric series, rounded to whole MB */
export function medianMb(samples: readonly number[]) {
    const sorted = [...samples].sort((a, b) => a - b);
    const middle = sorted.length / 2;
    return Math.round((sorted[Math.floor(middle)] + sorted[Math.ceil(middle) - 1]) / 2);
}

/** Format MB using base-2 GB (1024 MB = 1 GB) when >= 1024 MB, otherwise whole MB */
export function formatMemoryMb(mb: number, compact = false): string {
    if (mb >= 1024) {
        const gb = mb / 1024;
        if (compact) return `${gb >= 10 ? gb.toFixed(1) : gb.toFixed(2)} GB`;
        return `${gb.toFixed(2)} GB`;
    }
    return `${Math.round(mb)} MB`;
}

/** Format an axis tick value cleanly according to unit */
export function formatAxisTick(value: number, unit: BenchMetricUnit): string {
    if (value === 0) return "0";
    if (unit === "memory") {
        if (value >= 1024) {
            const gb = value / 1024;
            return Number.isInteger(gb) ? `${gb} GB` : `${gb.toFixed(1)} GB`;
        }
        return `${Math.round(value)} MB`;
    }
    if (unit === "percent") return `${Math.round(value)}%`;
    return Number.isInteger(value) ? `${value} ms` : `${value.toFixed(1)} ms`;
}

/** Format a metric value for readouts and tooltips */
export function formatMetricValue(value: number, unit: BenchMetricUnit): string {
    if (unit === "memory") return formatMemoryMb(value);
    if (unit === "percent") return `${value.toFixed(1)}%`;
    return value < 10 ? `${value.toFixed(2)} ms` : `${value.toFixed(1)} ms`;
}

/** Format elapsed seconds as Xm YYs (or Xm / Xs on clean boundaries) */
export function formatElapsedSec(seconds: number): string {
    const total = Math.max(0, Math.round(seconds));
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    if (mins === 0) return `${secs}s`;
    if (secs === 0) return `${mins}m`;
    return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

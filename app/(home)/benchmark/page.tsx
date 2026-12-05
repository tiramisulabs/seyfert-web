"use client";

import { Github01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { Fragment, useEffect, useMemo, useState } from "react";
import { BenchmarkChart, chartColor } from "@/components/benchmark-chart";
import {
  formatElapsedSec,
  formatMemoryMb,
  formatMetricValue,
  type Bench288Dataset,
  type BenchMetricUnit,
} from "@/lib/benchmark";
import { cn } from "@/lib/utils";
import nodeSeyfert from "@/public/bench/288s/node/seyfert.json";
import nodeDetritus from "@/public/bench/288s/node/detritus_client.json";
import nodeEris from "@/public/bench/288s/node/eris.json";
import nodeOceanic from "@/public/bench/288s/node/oceanic_js.json";
import nodeDiscord from "@/public/bench/288s/node/discord_js.json";

type RuntimeKey = "node" | "bun";
type MetricKey = "pss" | "rss" | "heapUsed" | "cpu" | "lagP99";
type LibraryKey = "seyfert" | "detritus_client" | "eris" | "oceanic_js" | "discord_js";
type RuntimeData = Record<LibraryKey, Bench288Dataset>;

const INITIAL_NODE_DATA: RuntimeData = {
  seyfert: nodeSeyfert as Bench288Dataset,
  detritus_client: nodeDetritus as Bench288Dataset,
  eris: nodeEris as Bench288Dataset,
  oceanic_js: nodeOceanic as Bench288Dataset,
  discord_js: nodeDiscord as Bench288Dataset,
};

const BUN_LOADERS = {
  seyfert: () => import("@/public/bench/288s/bun/seyfert.json"),
  detritus_client: () => import("@/public/bench/288s/bun/detritus_client.json"),
  eris: () => import("@/public/bench/288s/bun/eris.json"),
  oceanic_js: () => import("@/public/bench/288s/bun/oceanic_js.json"),
  discord_js: () => import("@/public/bench/288s/bun/discord_js.json"),
} as const;

// Seyfert owns --brand-indigo; competitors take distinct non-brand hues.
const LIBRARIES = {
  seyfert: { name: "Seyfert", version: "6.0.0", color: "indigo" },
  detritus_client: { name: "Detritus", version: "0.16.3", color: "orange" },
  eris: { name: "Eris", version: "0.18.0", color: "pink" },
  oceanic_js: { name: "Oceanic", version: "1.15.0", color: "emerald" },
  discord_js: { name: "discord.js", version: "14.28.1", color: "sky" },
} as const;

const ALL_LIBRARIES = Object.keys(LIBRARIES) as LibraryKey[];

const RUNTIMES: Record<RuntimeKey, string> = {
  node: "Node.js 22",
  bun: "Bun 1.4",
};

const METRICS: Record<
  MetricKey,
  { label: string; unit: BenchMetricUnit; description: string; summaryLabel: string }
> = {
  pss: {
    label: "PSS",
    unit: "memory",
    description:
      "Proportional Set Size — physical RAM across all 36 workers, counting shared runtime pages once (1 GB = 1024 MB)",
    summaryLabel: "Steady-state median",
  },
  rss: {
    label: "RSS",
    unit: "memory",
    description:
      "Resident Set Size — unadjusted sum across all 36 worker processes (counts shared runtime binary per process)",
    summaryLabel: "Steady-state median",
  },
  heapUsed: {
    label: "Heap used",
    unit: "memory",
    description: "JavaScript heap actively used across all 36 workers (V8 in Node.js, JavaScriptCore in Bun)",
    summaryLabel: "Steady-state median",
  },
  cpu: {
    label: "CPU",
    unit: "percent",
    description: "Aggregate CPU usage across 12 pinned hardware threads (100% = 1 full thread); steady state is near-idle, boot shows peak load",
    summaryLabel: "Steady-state median",
  },
  lagP99: {
    label: "Lag p99",
    unit: "ms",
    description: "Mean p99 event-loop delay across 36 workers via node:perf_hooks (steady state rests at the profiler idle floor; boot shows peak load)",
    summaryLabel: "Steady-state median",
  },
};

const METRIC_LABELS = Object.fromEntries(
  Object.entries(METRICS).map(([key, item]) => [key, item.label]),
) as Record<MetricKey, string>;

const BENCH_SOURCE = "https://github.com/tiramisulabs/benchmark";

const RUN = [
  ["Hardware", "Hetzner AX baremetal · AMD Ryzen 7 PRO 8700GE (8c/16t), 64 GB RAM, Ubuntu 24.04"],
  ["Workload", "288 shards (36 workers × 8) · 281,374 guilds · 349,040 events (8.56 GB uncompressed, base-2) · intents 53608191"],
  [
    "Method",
    "Deterministic Go gateway record & replay · 18-wave boot (max_concurrency 16) + 10 min steady-state · compress: none (omits zlib/zstd inflate overhead) · 0 REST calls, 0 reconnects · replayer pinned to cores 0–3, library to 4–15",
  ],
  [
    "Cache",
    "Guilds only across all clients — discord.js cannot disable channels (~10.8M) or roles (~10.1M) cache; Seyfert reads raw guild entries via MemoryAdapter instead of hydrating class instances; Eris trims guild sub-caches on guildCreate",
  ],
  [
    "Versions",
    ["Seyfert 6.0.0", "discord.js 14.28.1", "Eris 0.18.0", "Oceanic 1.15.0", "Detritus 0.16.3"],
  ],
  ["Runtimes", ["Node.js 22.23.5", "Bun 1.4.5"]],
] as const;

function SegmentControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="font-mono text-[10px] tracking-[0.18em] text-[var(--text-dim)] uppercase">
        {label}
      </legend>
      <div className="flex flex-wrap gap-1 rounded-lg border border-white/10 bg-[var(--space-void)]/60 p-1">
        {Object.entries(options).map(([key, optionLabel]) => {
          const active = key === value;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(key as T)}
              className={cn(
                "min-h-9 rounded-md px-3 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-indigo)]",
                active
                  ? "bg-white/12 text-[var(--text-bright)]"
                  : "text-[var(--text-dim)] hover:text-[var(--text-bright)]",
              )}
            >
              {String(optionLabel)}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

export default function Page() {
  const [metric, setMetric] = useState<MetricKey>("pss");
  const [runtime, setRuntime] = useState<RuntimeKey>("node");
  const [runtimeData, setRuntimeData] = useState<RuntimeData>(INITIAL_NODE_DATA);
  const [loadedRuntime, setLoadedRuntime] = useState<RuntimeKey>("node");
  const [isLoading, setIsLoading] = useState(false);
  const [selectedLibraries, setSelectedLibraries] = useState<LibraryKey[]>(ALL_LIBRARIES);
  const [focusKey, setFocusKey] = useState<LibraryKey | null>(null);

  useEffect(() => {
    if (runtime === "node") {
      setRuntimeData(INITIAL_NODE_DATA);
      setLoadedRuntime("node");
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    const loadBun = async () => {
      setIsLoading(true);
      const entries = await Promise.all(
        Object.entries(BUN_LOADERS).map(async ([key, loader]) => [
          key,
          (await loader()).default as Bench288Dataset,
        ]),
      );
      if (!cancelled) {
        setRuntimeData(Object.fromEntries(entries) as RuntimeData);
        setLoadedRuntime("bun");
        setIsLoading(false);
      }
    };

    void loadBun();
    return () => {
      cancelled = true;
    };
  }, [runtime]);

  const chartData = useMemo(() => {
    const baseTimes = runtimeData.seyfert.timeSec;
    return baseTimes.map((timeSec, index) => ({
      time: timeSec,
      timeLabel: formatElapsedSec(timeSec),
      seyfert: runtimeData.seyfert[metric][index] ?? runtimeData.seyfert[metric].at(-1) ?? 0,
      detritus_client:
        runtimeData.detritus_client[metric][index] ?? runtimeData.detritus_client[metric].at(-1) ?? 0,
      eris: runtimeData.eris[metric][index] ?? runtimeData.eris[metric].at(-1) ?? 0,
      oceanic_js: runtimeData.oceanic_js[metric][index] ?? runtimeData.oceanic_js[metric].at(-1) ?? 0,
      discord_js: runtimeData.discord_js[metric][index] ?? runtimeData.discord_js[metric].at(-1) ?? 0,
    }));
  }, [metric, runtimeData]);

  const medians = useMemo(() => {
    const entries = ALL_LIBRARIES.map((key) => ({
      key,
      value: runtimeData[key].steadyMedian[metric],
      bootPeak: metric === "cpu" ? runtimeData[key].bootPeak.cpu : metric === "lagP99" ? runtimeData[key].bootPeak.lagP99 : null,
    }));
    const seyfert = entries.find((entry) => entry.key === "seyfert")!.value;
    return entries
      .map((entry) => ({
        ...entry,
        ratio: seyfert > 0 ? entry.value / seyfert : 1,
      }))
      .sort((left, right) => {
        if (metric === "cpu" || metric === "lagP99") {
          return (left.bootPeak ?? left.value) - (right.bootPeak ?? right.value);
        }
        return left.value - right.value;
      });
  }, [metric, runtimeData]);

  const orderedLibraries = useMemo(() => {
    return [...selectedLibraries].sort(
      (left, right) => runtimeData[right].steadyMedian[metric] - runtimeData[left].steadyMedian[metric],
    );
  }, [metric, runtimeData, selectedLibraries]);

  const chartConfig = useMemo(
    () =>
      Object.fromEntries(
        orderedLibraries.map((key) => [
          key,
          { label: LIBRARIES[key].name, color: LIBRARIES[key].color },
        ]),
      ),
    [orderedLibraries],
  );

  const tableRows = useMemo(() => {
    return ALL_LIBRARIES.map((key) => ({ key, ds: runtimeData[key] })).sort(
      (a, b) => a.ds.steadyMedian.pss - b.ds.steadyMedian.pss,
    );
  }, [runtimeData]);

  const toggleLibrary = (key: LibraryKey) => {
    setSelectedLibraries((current) => {
      if (!current.includes(key)) return [...current, key];
      if (current.length === 1) return current;
      const next = current.filter((item) => item !== key);
      if (focusKey === key) setFocusKey(null);
      return next;
    });
  };

  const discordSelected = selectedLibraries.includes("discord_js");
  const isZoomedWithoutDiscord =
    !discordSelected && selectedLibraries.length === ALL_LIBRARIES.length - 1;

  const toggleZoomWithoutDiscord = () => {
    if (isZoomedWithoutDiscord) {
      setSelectedLibraries(ALL_LIBRARIES);
    } else {
      setSelectedLibraries(ALL_LIBRARIES.filter((k) => k !== "discord_js"));
      if (focusKey === "discord_js") setFocusKey(null);
    }
  };

  const activeMetric = METRICS[metric];
  const bootSec = runtimeData.seyfert.bootTimeSec;

  return (
    <div className="spiral-page relative min-h-screen overflow-hidden pt-15">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_72%_18%,rgba(129,140,248,0.09),transparent_34%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-30 [background-image:radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:28px_28px] [mask-image:linear-gradient(to_bottom,black,transparent_72%)]" />

      <div className="relative mx-auto w-full max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
        <section className="grid gap-10 lg:grid-cols-12 lg:gap-x-16">
          <div className="flex flex-col gap-6 lg:col-span-5">
            <h1 className="max-w-[13ch] text-balance text-4xl font-semibold leading-[1.04] tracking-[-0.025em] sm:text-5xl">
              Memory at <span className="text-[var(--brand-indigo)]">288-shard scale</span>
            </h1>
            <p className="max-w-[48ch] text-[15px] leading-relaxed text-[var(--text-dim)]">
              Five Discord clients replaying the exact same 281,374-guild production capture across 36 workers.
              Zero rate-limit noise, zero drift — every library receives the same 349,040 events in the same order.
            </p>
            <Link
              href={BENCH_SOURCE}
              className="flex min-h-11 w-fit items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-[var(--text-dim)] transition-colors hover:text-[var(--text-bright)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand-indigo)]"
            >
              <HugeiconsIcon icon={Github01Icon} className="size-4" />
              BENCHMARK SOURCE ↗
            </Link>
          </div>

          <div className="lg:col-span-7 lg:col-start-6 lg:pt-4">
            <dl className="border-t border-white/10">
              {RUN.map(([term, value]) => (
                <div
                  key={term}
                  className="grid grid-cols-[5.5rem_1fr] items-baseline gap-3 border-b border-white/10 py-3.5 sm:grid-cols-[7rem_1fr]"
                >
                  <dt className="font-mono text-[10px] tracking-[0.16em] text-[var(--text-dim)] uppercase">
                    {term}
                  </dt>
                  <dd className="text-sm font-medium text-[var(--text-bright)]">
                    {typeof value === "string"
                      ? value
                      : value.map((item, index) => (
                          <Fragment key={item}>
                            {index > 0 && " · "}
                            <span className="whitespace-nowrap">{item}</span>
                          </Fragment>
                        ))}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="relative mt-14 overflow-hidden rounded-xl border border-white/10 bg-[var(--space-deep)]/80 backdrop-blur-sm sm:mt-20">
          <div className="flex flex-col gap-6 border-b border-white/10 px-4 py-5 sm:px-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h2 className="text-xl font-semibold tracking-[-0.015em]">
                {activeMetric.label} over time
              </h2>
              <p className="mt-1 text-xs text-[var(--text-dim)]">{activeMetric.description}</p>
            </div>

            <div className="flex flex-col gap-4 sm:flex-row">
              <SegmentControl label="Runtime" value={runtime} options={RUNTIMES} onChange={setRuntime} />
              <SegmentControl label="Metric" value={metric} options={METRIC_LABELS} onChange={setMetric} />
            </div>
          </div>

          <div className="border-b border-white/8 px-4 py-4 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[10px] tracking-[0.16em] text-[var(--text-dim)] uppercase">
                {activeMetric.summaryLabel} · {RUNTIMES[loadedRuntime]} · {activeMetric.label} · click any library to rescale
              </p>
              <button
                type="button"
                onClick={toggleZoomWithoutDiscord}
                className="min-h-8 rounded-md border border-white/10 bg-[var(--space-void)]/60 px-2.5 py-1 font-mono text-[10px] tracking-[0.12em] text-[var(--brand-indigo)] uppercase transition-colors hover:border-[var(--brand-indigo)]/50 hover:bg-[var(--brand-indigo)]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-indigo)]"
              >
                {isZoomedWithoutDiscord ? "Show all 5" : "Hide discord.js to zoom"}
              </button>
            </div>

            <div
              className="mt-3 grid grid-cols-2 divide-x divide-y divide-white/8 overflow-hidden rounded-lg border border-white/10 sm:grid-cols-5 sm:divide-y-0"
              aria-label="Libraries in the chart"
            >
              {medians.map(({ key, value, bootPeak, ratio }) => {
                const active = selectedLibraries.includes(key);
                const onlyRemaining = active && selectedLibraries.length === 1;
                const isSeyfert = key === "seyfert";
                const showBootSubline = metric === "cpu" || metric === "lagP99";
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    aria-disabled={onlyRemaining || undefined}
                    title={onlyRemaining ? "At least one series must stay visible" : undefined}
                    onClick={() => toggleLibrary(key)}
                    onPointerEnter={() => active && setFocusKey(key)}
                    onPointerLeave={() => setFocusKey(null)}
                    onFocus={() => active && setFocusKey(key)}
                    onBlur={() => setFocusKey(null)}
                    className={cn(
                      "flex flex-col items-start gap-1 px-3 py-3 text-left transition-[opacity,background-color] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--brand-indigo)] first:col-span-2 sm:first:col-span-1",
                      isSeyfert
                        ? "bg-[var(--brand-indigo)]/[0.08] hover:bg-[var(--brand-indigo)]/[0.12]"
                        : "bg-[var(--space-void)]/40 hover:bg-white/[0.04]",
                      !active && "opacity-40",
                      onlyRemaining && "cursor-default",
                    )}
                  >
                    <span className="flex items-center gap-2 font-mono text-[10px] tracking-[0.08em] text-[var(--text-dim)]">
                      <span
                        aria-hidden
                        className="size-2 rounded-sm"
                        style={{ backgroundColor: chartColor(LIBRARIES[key].color) }}
                      />
                      {LIBRARIES[key].name}
                    </span>
                    <span className="text-xl font-semibold tabular-nums tracking-[-0.02em] text-[var(--text-bright)]">
                      {formatMetricValue(value, activeMetric.unit)}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-dim)]">
                      {showBootSubline && bootPeak !== null
                        ? `${metric === "lagP99" ? "Boot worst" : "Boot peak"}: ${formatMetricValue(bootPeak, activeMetric.unit)}`
                        : isSeyfert
                          ? "Baseline"
                          : `${ratio.toFixed(2)}× Seyfert`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative h-[340px] px-2 pt-7 pb-4 sm:h-[480px] sm:px-5" aria-busy={isLoading}>
            {isLoading && (
              <div className="absolute inset-0 z-20 grid place-items-center bg-[var(--space-deep)]/70 backdrop-blur-sm">
                <div className="flex items-center gap-3 font-mono text-[10px] tracking-[0.18em] text-[var(--text-dim)] uppercase">
                  <span className="size-2 animate-pulse rounded-full bg-[var(--brand-indigo)]" />
                  Loading…
                </div>
              </div>
            )}

            <BenchmarkChart
              data={chartData}
              config={chartConfig}
              unit={activeMetric.unit}
              focusKey={focusKey}
              markerTime={bootSec}
              markerLabel={`Steady state · ${formatElapsedSec(bootSec)}`}
              ariaLabel={`${activeMetric.label} across 288 shards over time on ${RUNTIMES[loadedRuntime]}. Full values follow in the table.`}
            />
          </div>

          <div className="border-t border-white/10 px-4 py-5 sm:px-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-[10px] tracking-[0.16em] text-[var(--text-dim)] uppercase">
                Boot vs steady-state breakdown · {RUNTIMES[loadedRuntime]} · 288 shards (36 workers × 8)
              </p>
              <p className="font-mono text-[10px] tracking-[0.12em] text-[var(--text-dim)] uppercase">
                281,374 guilds · 0 crashes · 0 resumes
              </p>
            </div>

            <div className="relative mt-4">
              <div className="overflow-x-auto pb-1">
                <table className="w-full min-w-[680px] border-collapse text-left font-mono text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-white/10 text-[10px] tracking-[0.12em] text-[var(--text-dim)] uppercase">
                      <th className="py-2.5 pr-4 font-normal">Library</th>
                      <th className="px-3 py-2.5 text-right font-normal">Steady PSS</th>
                      <th className="px-3 py-2.5 text-right font-normal">Steady RSS</th>
                      <th className="px-3 py-2.5 text-right font-normal">Steady Heap</th>
                      <th className="px-3 py-2.5 text-right font-normal">Boot Peak PSS</th>
                      <th className="px-3 py-2.5 text-right font-normal">Boot Peak CPU</th>
                      <th className="py-2.5 pl-3 text-right font-normal">Boot Worst Lag p99</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.map(({ key, ds }) => {
                      const isSeyfert = key === "seyfert";
                      return (
                        <tr
                          key={key}
                          className={cn(
                            "border-b border-white/8 transition-colors hover:bg-white/[0.02]",
                            isSeyfert && "bg-[var(--brand-indigo)]/[0.05]",
                          )}
                        >
                          <td className="py-3 pr-4">
                            <span className="flex items-center gap-2.5">
                              <span
                                aria-hidden
                                className="size-2 rounded-sm"
                                style={{ backgroundColor: chartColor(LIBRARIES[key].color) }}
                              />
                              <span
                                className={cn(
                                  "font-medium",
                                  isSeyfert ? "text-[var(--brand-indigo)]" : "text-[var(--text-bright)]",
                                )}
                              >
                                {ds.name}
                              </span>
                              <span className="text-[10px] text-[var(--text-dim)]">{ds.version}</span>
                            </span>
                          </td>
                          <td
                            className={cn(
                              "px-3 py-3 text-right font-medium",
                              isSeyfert ? "text-[var(--brand-indigo)]" : "text-[var(--text-bright)]",
                            )}
                          >
                            {formatMemoryMb(ds.steadyMedian.pss)}
                          </td>
                          <td className="px-3 py-3 text-right text-[var(--text-dim)]">
                            {formatMemoryMb(ds.steadyMedian.rss)}
                          </td>
                          <td className="px-3 py-3 text-right text-[var(--text-dim)]">
                            {formatMemoryMb(ds.steadyMedian.heapUsed)}
                          </td>
                          <td className="px-3 py-3 text-right text-[var(--text-dim)]">
                            {formatMemoryMb(ds.bootPeak.pss)}
                          </td>
                          <td className="px-3 py-3 text-right text-[var(--text-dim)]">
                            {ds.bootPeak.cpu.toFixed(1)}%
                          </td>
                          <td className="py-3 pl-3 text-right text-[var(--text-dim)]">
                            {formatMetricValue(ds.bootPeak.lagP99, "ms")}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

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
import nodeSeyfert from "@/public/bench/288s/node/seyfert-parity.json";
import nodeDetritus from "@/public/bench/288s/node/detritus_client-parity.json";
import nodeEris from "@/public/bench/288s/node/eris-parity.json";
import nodeOceanic from "@/public/bench/288s/node/oceanic_js-parity.json";
import nodeDiscord from "@/public/bench/288s/node/discord_js-parity.json";
import bunSeyfertAotMinimal from "@/public/bench/288s/bun/seyfert_aot.json";
import bunSeyfertAotParity from "@/public/bench/288s/bun/seyfert_aot-parity.json";
import bunDiscordMinimal from "@/public/bench/288s/bun/discord_js.json";

type RuntimeKey = "node" | "bun";
type CacheProfileKey = "minimal" | "parity";
type MetricKey = "pss" | "rss" | "heapUsed" | "cpu" | "lagP99";
type BaseLibraryKey = "seyfert" | "detritus_client" | "eris" | "oceanic_js" | "discord_js";
type LibraryKey = "seyfert_aot" | BaseLibraryKey;
type RuntimeData = Record<BaseLibraryKey, Bench288Dataset> &
  Partial<Record<"seyfert_aot", Bench288Dataset>>;

const INITIAL_NODE_PARITY: RuntimeData = {
  seyfert: nodeSeyfert as Bench288Dataset,
  detritus_client: nodeDetritus as Bench288Dataset,
  eris: nodeEris as Bench288Dataset,
  oceanic_js: nodeOceanic as Bench288Dataset,
  discord_js: nodeDiscord as Bench288Dataset,
};

const DATASET_LOADERS: Record<
  `${RuntimeKey}:${CacheProfileKey}`,
  Partial<Record<LibraryKey, () => Promise<{ default: unknown }>>>
> = {
  "node:minimal": {
    seyfert: () => import("@/public/bench/288s/node/seyfert.json"),
    detritus_client: () => import("@/public/bench/288s/node/detritus_client.json"),
    eris: () => import("@/public/bench/288s/node/eris.json"),
    oceanic_js: () => import("@/public/bench/288s/node/oceanic_js.json"),
    discord_js: () => import("@/public/bench/288s/node/discord_js.json"),
  },
  "node:parity": {
    seyfert: async () => ({ default: nodeSeyfert }),
    detritus_client: async () => ({ default: nodeDetritus }),
    eris: async () => ({ default: nodeEris }),
    oceanic_js: async () => ({ default: nodeOceanic }),
    discord_js: async () => ({ default: nodeDiscord }),
  },
  "bun:minimal": {
    seyfert_aot: async () => ({ default: bunSeyfertAotMinimal }),
    seyfert: () => import("@/public/bench/288s/bun/seyfert.json"),
    detritus_client: () => import("@/public/bench/288s/bun/detritus_client.json"),
    eris: () => import("@/public/bench/288s/bun/eris.json"),
    oceanic_js: () => import("@/public/bench/288s/bun/oceanic_js.json"),
    discord_js: async () => ({ default: bunDiscordMinimal }),
  },
  "bun:parity": {
    seyfert_aot: async () => ({ default: bunSeyfertAotParity }),
    seyfert: () => import("@/public/bench/288s/bun/seyfert-parity.json"),
    detritus_client: () => import("@/public/bench/288s/bun/detritus_client-parity.json"),
    eris: () => import("@/public/bench/288s/bun/eris-parity.json"),
    oceanic_js: () => import("@/public/bench/288s/bun/oceanic_js-parity.json"),
    discord_js: async () => ({ default: bunDiscordMinimal }),
  },
};

// Seyfert owns --brand-indigo and --brand-purple (AOT); competitors take distinct non-brand hues.
const LIBRARIES = {
  seyfert_aot: { name: "Seyfert AOT", version: "6.2.0 · Bun 1.5", color: "purple" },
  seyfert: { name: "Seyfert", version: "6.2.0", color: "indigo" },
  detritus_client: { name: "Detritus", version: "1.0.0-rc.1", color: "orange" },
  eris: { name: "Eris", version: "0.18.0", color: "pink" },
  oceanic_js: { name: "Oceanic", version: "1.15.0", color: "emerald" },
  discord_js: { name: "discord.js", version: "14.28.1", color: "sky" },
} as const;

const NODE_LIBRARIES: LibraryKey[] = ["seyfert", "detritus_client", "eris", "oceanic_js", "discord_js"];
const BUN_LIBRARIES: LibraryKey[] = [
  "seyfert_aot",
  "seyfert",
  "detritus_client",
  "eris",
  "oceanic_js",
  "discord_js",
];

const RUNTIMES: Record<RuntimeKey, string> = {
  node: "Node.js 22",
  bun: "Bun 1.4 / 1.5 AOT",
};

const AOT_MINIMAL_VS_DISCORD = (
  bunDiscordMinimal.steadyMedian.pss / bunSeyfertAotMinimal.steadyMedian.pss
).toFixed(1);
const AOT_PARITY_VS_DISCORD = (
  bunDiscordMinimal.steadyMedian.pss / bunSeyfertAotParity.steadyMedian.pss
).toFixed(2);
const AOT_PARITY_DELTA_VS_NODE_MB =
  nodeSeyfert.steadyMedian.pss - bunSeyfertAotParity.steadyMedian.pss;

const CACHE_PROFILES: Record<CacheProfileKey, string> = {
  parity: "Same cache",
  minimal: "Minimal",
};

const CACHE_DESCRIPTIONS: Record<CacheProfileKey, string> = {
  minimal: "Guilds only where supported (discord.js retains channels & roles by design)",
  parity: "Guilds + channels (~10.8M) + roles (~10.1M) + overwrites enabled on every client",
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
    description:
      "Aggregate CPU across 12 pinned hardware threads (100% = 1 full thread); steady state is near-idle, boot shows peak load",
    summaryLabel: "Steady-state median",
  },
  lagP99: {
    label: "Lag p99",
    unit: "ms",
    description:
      "Mean p99 event-loop delay across 36 workers via node:perf_hooks (steady state rests at the profiler idle floor; boot shows peak load)",
    summaryLabel: "Steady-state median",
  },
};

const METRIC_LABELS = Object.fromEntries(
  Object.entries(METRICS).map(([key, item]) => [key, item.label]),
) as Record<MetricKey, string>;

const BENCH_SOURCE = "https://github.com/tiramisulabs/benchmark";

// Compact header summary so the interactive chart lands above the fold.
const COMPACT_RUN = [
  ["Workload", "288 shards (36 workers × 8) · 281,374 guilds · 349,040 events (8.56 GB)"],
  ["Replay", "Deterministic Go gateway · 18-wave boot (95s) + 10m steady · Node 22.23, Bun 1.4.5 & Bun 1.5.0 AOT"],
  ["Runs", "One 14m run per runtime and cache profile · measures holding the cache, not reading it"],
  ["Versions", ["Seyfert 6.2.0 (AOT + Parity)", "Detritus 1.0.0-rc.1", "Eris 0.18.0", "Oceanic 1.15.0", "discord.js 14.28.1"]],
] as const;

const METHODOLOGY_DETAILS = [
  ["Hardware", "Hetzner AX baremetal · AMD Ryzen 7 PRO 8700GE (8c/16t), 64 GB RAM, Ubuntu 24.04.5 LTS"],
  ["Isolation", "Go mock gateway pinned to cores 0–3; 36 client workers pinned to cores 4–15; 100% identical byte stream"],
  ["Intents & wire", "Intents 53608191 (all standard + GUILD_MEMBERS + MESSAGE_CONTENT) · compress: none (omits zlib/zstd inflate overhead)"],
  ["Minimal profile", "Guilds only across Seyfert, Detritus (1.0.0-rc.1 beta), Eris (trims sub-caches on guildCreate), and Oceanic; discord.js cannot disable channels (~10.8M) or roles (~10.1M)"],
  ["Same cache profile", "Guilds + channels + roles + permission overwrites enabled identically on all five libraries"],
  ["Bun 1.5 AOT", "Seyfert is the only benchmarked library with first-class Bun AOT support (`bun seyfert compile ./src/seyfert.ts --outfile ./dist/seyfert-aot` — 83 MB native binary, 0.86s build). A Bun 1.5.0 JIT minimal reference run (1.77 GB PSS, 61.8% boot CPU) isolates the AOT gain at -31.9% PSS and -25.2% boot CPU"],
  ["Bun 1.5 lag floor", "In Bun 1.5.0, node:perf_hooks monitorEventLoopDelay({ resolution: 10 }) reports a +10 ms baseline floor on both JIT (10.80 ms steady) and AOT (10.80–10.81 ms steady), matching Bun 1.4.5's 0.81–0.82 ms steady lag once the 10 ms floor is accounted for"],
  ["Configuration", "Each library runs its built-in cache with only its documented on/off toggles. Seyfert uses the stock MemoryAdapter with no custom filters or cache resources: the out-of-the-box setup, not a tuned one"],
  ["Raw vs built", "Seyfert keeps raw API payloads in MemoryAdapter and builds structures on each cache read; the other libraries store built objects. No read workload runs here, so that read-time cost is not measured"],
  ["Scope & units", "Base-2 memory units (1 GB = 1024 MB) · 14m replay (95s boot + 10m steady), 0 REST calls, 0 disconnects/resumes"],
] as const;

const EXCLUDED_LIBRARIES = [
  [
    "Discordeno",
    "Ships without a built-in cache by default (requires an external cache plugin or custom proxy), so there is no comparable out-of-the-box gateway cache footprint to measure.",
  ],
] as const;

// discord.js cannot drop channels or roles, so a Minimal ratio against it measures what each library can turn off.
function libraryCardSubline({
  key,
  ratio,
  bootPeak,
  metric,
  profile,
}: {
  key: LibraryKey;
  ratio: number;
  bootPeak: number | null;
  metric: MetricKey;
  profile: CacheProfileKey;
}): string {
  if (bootPeak !== null) {
    const label = metric === "lagP99" ? "Boot worst" : "Boot peak";
    const suffix = key === "seyfert_aot" && metric === "lagP99" ? "*" : "";
    return `${label}: ${formatMetricValue(bootPeak, METRICS[metric].unit)}${suffix}`;
  }
  if (key === "seyfert_aot") return `${ratio.toFixed(2)}× Bun 1.4 Seyfert`;
  if (key === "seyfert") return "Baseline";
  if (key === "discord_js" && profile === "minimal") return "Channels + roles forced";
  return `${ratio.toFixed(2)}× Seyfert`;
}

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
    <fieldset className="flex flex-col gap-1.5">
      <legend className="font-mono text-[10px] tracking-[0.16em] text-[var(--text-dim)] uppercase">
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
                "min-h-8 rounded-md px-2.5 py-1 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-indigo)]",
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
  const [cacheProfile, setCacheProfile] = useState<CacheProfileKey>("parity");
  const [runtimeData, setRuntimeData] = useState<RuntimeData>(INITIAL_NODE_PARITY);
  const [loadedKey, setLoadedKey] = useState<`${RuntimeKey}:${CacheProfileKey}`>("node:parity");
  const [isLoading, setIsLoading] = useState(false);
  const [selectedLibraries, setSelectedLibraries] = useState<LibraryKey[]>(BUN_LIBRARIES);
  const [focusKey, setFocusKey] = useState<LibraryKey | null>(null);

  useEffect(() => {
    const targetKey: `${RuntimeKey}:${CacheProfileKey}` = `${runtime}:${cacheProfile}`;
    if (targetKey === "node:parity") {
      setRuntimeData(INITIAL_NODE_PARITY);
      setLoadedKey("node:parity");
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    const loadDataset = async () => {
      setIsLoading(true);
      const entries = await Promise.all(
        Object.entries(DATASET_LOADERS[targetKey]).map(async ([key, loader]) => [
          key,
          (await loader()).default as Bench288Dataset,
        ]),
      );
      if (!cancelled) {
        setRuntimeData(Object.fromEntries(entries) as RuntimeData);
        setLoadedKey(targetKey);
        setIsLoading(false);
      }
    };

    void loadDataset();
    return () => {
      cancelled = true;
    };
  }, [runtime, cacheProfile]);

  const [loadedRuntime, loadedProfile] = loadedKey.split(":") as [RuntimeKey, CacheProfileKey];
  const availableLibraries = useMemo(
    () => (loadedRuntime === "bun" && runtimeData.seyfert_aot ? BUN_LIBRARIES : NODE_LIBRARIES),
    [loadedRuntime, runtimeData],
  );
  const activeSelectedLibraries = useMemo(() => {
    const filtered = selectedLibraries.filter((key) => availableLibraries.includes(key));
    return filtered.length > 0 ? filtered : availableLibraries;
  }, [availableLibraries, selectedLibraries]);

  // Re-enable all series when switching to Same cache so nothing stays hidden from a Minimal zoom.
  const handleCacheProfileChange = (next: CacheProfileKey) => {
    setCacheProfile(next);
    if (next === "parity") {
      setSelectedLibraries(BUN_LIBRARIES);
    }
  };

  const inspectBunAot = () => {
    setRuntime("bun");
    setSelectedLibraries((current) =>
      current.includes("seyfert_aot") ? current : ["seyfert_aot", ...current],
    );
  };

  const chartData = useMemo(() => {
    const baseTimes = runtimeData.seyfert.timeSec;
    return baseTimes.map((timeSec, index) => {
      const row: Record<string, number | string> = {
        time: timeSec,
        timeLabel: formatElapsedSec(timeSec),
      };
      for (const key of availableLibraries) {
        const ds = runtimeData[key];
        if (ds) {
          row[key] = ds[metric][index] ?? ds[metric].at(-1) ?? 0;
        }
      }
      return row as Record<string, unknown> & { time: number; timeLabel: string };
    });
  }, [availableLibraries, metric, runtimeData]);

  const medians = useMemo(() => {
    const entries = availableLibraries
      .map((key) => {
        const ds = runtimeData[key];
        if (!ds) return null;
        return {
          key,
          value: ds.steadyMedian[metric],
          bootPeak:
            metric === "cpu"
              ? ds.bootPeak.cpu
              : metric === "lagP99"
                ? ds.bootPeak.lagP99
                : null,
        };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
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
  }, [availableLibraries, metric, runtimeData]);

  const orderedLibraries = useMemo(() => {
    return [...activeSelectedLibraries].sort(
      (left, right) =>
        (runtimeData[right]?.steadyMedian[metric] ?? 0) -
        (runtimeData[left]?.steadyMedian[metric] ?? 0),
    );
  }, [activeSelectedLibraries, metric, runtimeData]);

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
    return availableLibraries
      .map((key) => {
        const ds = runtimeData[key];
        return ds ? { key, ds } : null;
      })
      .filter((row): row is { key: LibraryKey; ds: Bench288Dataset } => row !== null)
      .sort((a, b) => a.ds.steadyMedian.pss - b.ds.steadyMedian.pss);
  }, [availableLibraries, runtimeData]);

  const toggleLibrary = (key: LibraryKey) => {
    setSelectedLibraries((current) => {
      const visible = current.filter((item) => availableLibraries.includes(item));
      if (!visible.includes(key)) return [...current, key];
      if (visible.length === 1) return current;
      const next = current.filter((item) => item !== key);
      if (focusKey === key) setFocusKey(null);
      return next;
    });
  };

  const discordSelected = activeSelectedLibraries.includes("discord_js");
  const isZoomedWithoutDiscord =
    !discordSelected && activeSelectedLibraries.length === availableLibraries.length - 1;

  const toggleZoomWithoutDiscord = () => {
    if (isZoomedWithoutDiscord) {
      setSelectedLibraries(BUN_LIBRARIES);
    } else {
      setSelectedLibraries(BUN_LIBRARIES.filter((k) => k !== "discord_js"));
      if (focusKey === "discord_js") setFocusKey(null);
    }
  };

  const activeMetric = METRICS[metric];
  const bootSec = runtimeData.seyfert.bootTimeSec;

  return (
    <div className="spiral-page relative min-h-screen overflow-hidden pt-15">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_72%_18%,rgba(129,140,248,0.09),transparent_34%)]" />
      <div className="pointer-events-none absolute inset-0 opacity-30 [background-image:radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:28px_28px] [mask-image:linear-gradient(to_bottom,black,transparent_72%)]" />

      <div className="relative mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <section className="grid items-end gap-6 lg:grid-cols-12 lg:gap-x-12">
          <div className="flex flex-col gap-2.5 lg:col-span-5">
            <h1 className="text-balance text-3xl font-semibold leading-[1.06] tracking-[-0.025em] sm:text-4xl">
              Memory at <span className="whitespace-nowrap text-[var(--brand-indigo)]">288-shard scale</span>
            </h1>
            <p className="max-w-[46ch] text-sm leading-relaxed text-[var(--text-dim)]">
              Five Discord clients replaying the same 281,374-guild production capture across 36 workers.
            </p>
            <Link
              href={BENCH_SOURCE}
              className="flex min-h-9 w-fit items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-[var(--text-dim)] transition-colors hover:text-[var(--text-bright)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand-indigo)]"
            >
              <HugeiconsIcon icon={Github01Icon} className="size-4" />
              BENCHMARK SOURCE ↗
            </Link>
          </div>

          <div className="lg:col-span-7 lg:col-start-6">
            <dl className="border-t border-white/10">
              {COMPACT_RUN.map(([term, value]) => (
                <div
                  key={term}
                  className="grid grid-cols-[5rem_1fr] items-baseline gap-3 border-b border-white/10 py-2 sm:grid-cols-[5.5rem_1fr]"
                >
                  <dt className="font-mono text-[10px] tracking-[0.14em] text-[var(--text-dim)] uppercase">
                    {term}
                  </dt>
                  <dd className="text-xs font-medium text-[var(--text-bright)] sm:text-[13px]">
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

        <section className="mt-6 border-t border-b border-white/10 py-4">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <p className="flex items-center gap-2 font-mono text-[10px] tracking-[0.16em] text-[var(--brand-purple)] uppercase">
                <span aria-hidden className="size-2 rounded-sm bg-[var(--brand-purple)]" />
                FIRST-CLASS BUN 1.5 AOT · ONLY BENCHMARKED FRAMEWORK WITH NATIVE AOT COMPILATION
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-dim)] sm:text-[13px]">
                <code className="font-mono text-[var(--text-bright)]">bun seyfert compile</code> bundles config,
                commands, components, events, and locales into an 83 MB native binary (0.86s build) — cutting minimal
                PSS to{" "}
                <span className="font-mono font-medium text-[var(--text-bright)]">
                  {formatMemoryMb(bunSeyfertAotMinimal.steadyMedian.pss)}
                </span>{" "}
                ({AOT_MINIMAL_VS_DISCORD}× lighter than discord.js) and full-parity PSS to{" "}
                <span className="font-mono font-medium text-[var(--text-bright)]">
                  {formatMemoryMb(bunSeyfertAotParity.steadyMedian.pss)}
                </span>{" "}
                ({formatMemoryMb(AOT_PARITY_DELTA_VS_NODE_MB)} below Node 22, {AOT_PARITY_VS_DISCORD}× lighter than
                discord.js, {bunSeyfertAotParity.bootPeak.cpu.toFixed(1)}% boot CPU).
              </p>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={inspectBunAot}
                aria-pressed={runtime === "bun"}
                className={cn(
                  "min-h-8 rounded-md border px-3 py-1 font-mono text-[10px] tracking-[0.14em] uppercase transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-purple)]",
                  runtime === "bun"
                    ? "border-[var(--brand-purple)]/60 bg-[var(--brand-purple)]/15 text-[var(--text-bright)]"
                    : "border-white/15 bg-[var(--space-deep)]/70 text-[var(--text-bright)] hover:border-[var(--brand-purple)]/60 hover:bg-[var(--brand-purple)]/10",
                )}
              >
                {runtime === "bun" ? "Viewing Bun AOT" : "Compare in Bun chart"}
              </button>
              <Link
                href="/docs/recipes/bun-compile"
                className="flex min-h-8 items-center font-mono text-[10px] tracking-[0.16em] text-[var(--text-dim)] uppercase transition-colors hover:text-[var(--text-bright)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand-indigo)]"
              >
                STANDALONE BUN GUIDE ↗
              </Link>
            </div>
          </div>
        </section>

        <section className="relative mt-6 overflow-hidden rounded-xl border border-white/10 bg-[var(--space-deep)]/80 backdrop-blur-sm">
          <div className="flex flex-col gap-3.5 border-b border-white/10 px-4 py-4 sm:px-6">
            <div className="min-w-0">
              <h2 className="text-lg font-semibold tracking-[-0.015em] sm:text-xl">
                {activeMetric.label} over time
              </h2>
              <p className="mt-0.5 text-xs text-[var(--text-dim)]">
                {activeMetric.description}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-[var(--text-dim)]">
                Cache: {CACHE_DESCRIPTIONS[cacheProfile]}
              </p>
            </div>

            <div className="flex flex-wrap items-end gap-3">
              <SegmentControl label="Runtime" value={runtime} options={RUNTIMES} onChange={setRuntime} />
              <SegmentControl
                label="Cache"
                value={cacheProfile}
                options={CACHE_PROFILES}
                onChange={handleCacheProfileChange}
              />
              <SegmentControl label="Metric" value={metric} options={METRIC_LABELS} onChange={setMetric} />
            </div>
          </div>

          <div className="border-b border-white/8 px-4 py-3.5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[10px] tracking-[0.14em] text-[var(--text-dim)] uppercase">
                {activeMetric.summaryLabel} · {RUNTIMES[loadedRuntime]} · {CACHE_PROFILES[loadedProfile]} · {activeMetric.label} · click to toggle
              </p>
              {cacheProfile === "minimal" && (
                <button
                  type="button"
                  onClick={toggleZoomWithoutDiscord}
                  className="min-h-8 rounded-md border border-white/10 bg-[var(--space-void)]/60 px-2.5 py-1 font-mono text-[10px] tracking-[0.12em] text-[var(--brand-indigo)] uppercase transition-colors hover:border-[var(--brand-indigo)]/50 hover:bg-[var(--brand-indigo)]/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-indigo)]"
                >
                  {isZoomedWithoutDiscord ? `Show all ${availableLibraries.length}` : "Hide discord.js to zoom"}
                </button>
              )}
            </div>

            {loadedRuntime === "bun" && metric === "lagP99" && (
              <p className="mt-1.5 font-mono text-[10px] text-[var(--text-dim)]">
                * Bun 1.5.0&apos;s monitorEventLoopDelay(&#123; resolution: 10 &#125;) adds a +10 ms idle floor on both
                JIT (10.80 ms) and AOT (10.80–10.81 ms) vs Bun 1.4.5 (0.81–0.82 ms).
              </p>
            )}

            <div
              className={cn(
                "mt-2.5 grid grid-cols-2 divide-x divide-y divide-white/8 overflow-hidden rounded-lg border border-white/10",
                availableLibraries.length === 6
                  ? "sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0"
                  : "sm:grid-cols-5 sm:divide-y-0",
              )}
              aria-label="Libraries in the chart"
            >
              {medians.map(({ key, value, bootPeak, ratio }) => {
                const active = activeSelectedLibraries.includes(key);
                const onlyRemaining = active && activeSelectedLibraries.length === 1;
                const isSeyfert = key === "seyfert";
                const isSeyfertAot = key === "seyfert_aot";
                const showBootSubline = metric === "cpu" || metric === "lagP99";
                const subline = libraryCardSubline({
                  key,
                  ratio,
                  bootPeak: showBootSubline ? bootPeak : null,
                  metric,
                  profile: loadedProfile,
                });
                const valueSuffix = isSeyfertAot && metric === "lagP99" ? "*" : "";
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
                      "flex flex-col items-start gap-1 px-3 py-2.5 text-left transition-[opacity,background-color] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--brand-indigo)]",
                      availableLibraries.length === 5 && "first:col-span-2 sm:first:col-span-1",
                      isSeyfertAot
                        ? "bg-[var(--brand-purple)]/[0.09] hover:bg-[var(--brand-purple)]/[0.14]"
                        : isSeyfert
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
                      {valueSuffix}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-dim)]">{subline}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="relative h-[340px] px-2 pt-7 pb-4 sm:h-[460px] sm:px-5" aria-busy={isLoading}>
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
              ariaLabel={`${activeMetric.label} across 288 shards (${CACHE_PROFILES[loadedProfile]}) over time on ${RUNTIMES[loadedRuntime]}. Full values follow in the table.`}
            />
          </div>

          <div className="border-t border-white/10 px-4 py-5 sm:px-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-[10px] tracking-[0.16em] text-[var(--text-dim)] uppercase">
                Boot vs steady-state · {RUNTIMES[loadedRuntime]} · {CACHE_PROFILES[loadedProfile]}
              </p>
              <p className="font-mono text-[10px] tracking-[0.12em] text-[var(--text-dim)] uppercase">
                281,374 guilds · 0 crashes · 0 resumes
              </p>
            </div>

            <div className="relative mt-3">
              <div className="overflow-x-auto pb-1">
                <table className="w-full min-w-[880px] border-collapse text-left font-mono text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-white/10 text-[10px] tracking-[0.12em] text-[var(--text-dim)] uppercase">
                      <th className="py-2.5 pr-4 font-normal">Library</th>
                      <th className="px-3 py-2.5 text-right font-normal">Steady PSS</th>
                      <th className="px-3 py-2.5 text-right font-normal">Steady RSS</th>
                      <th className="px-3 py-2.5 text-right font-normal">Steady Heap</th>
                      <th className="px-3 py-2.5 text-right font-normal">Steady CPU</th>
                      <th className="px-3 py-2.5 text-right font-normal">Steady Lag p99</th>
                      <th className="px-3 py-2.5 text-right font-normal">Boot Peak PSS</th>
                      <th className="px-3 py-2.5 text-right font-normal">Boot Peak CPU</th>
                      <th className="py-2.5 pl-3 text-right font-normal">Boot Worst Lag p99</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tableRows.map(({ key, ds }) => {
                      const isSeyfert = key === "seyfert";
                      const isSeyfertAot = key === "seyfert_aot";
                      const lagSuffix = isSeyfertAot ? "*" : "";
                      return (
                        <tr
                          key={key}
                          className={cn(
                            "border-b border-white/8 transition-colors hover:bg-white/[0.02]",
                            isSeyfertAot && "bg-[var(--brand-purple)]/[0.06]",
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
                                  isSeyfertAot
                                    ? "text-[var(--brand-purple)]"
                                    : isSeyfert
                                      ? "text-[var(--brand-indigo)]"
                                      : "text-[var(--text-bright)]",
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
                              isSeyfertAot
                                ? "text-[var(--brand-purple)]"
                                : isSeyfert
                                  ? "text-[var(--brand-indigo)]"
                                  : "text-[var(--text-bright)]",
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
                            {ds.steadyMedian.cpu.toFixed(1)}%
                          </td>
                          <td className="px-3 py-3 text-right text-[var(--text-dim)]">
                            {formatMetricValue(ds.steadyMedian.lagP99, "ms")}
                            {lagSuffix}
                          </td>
                          <td className="px-3 py-3 text-right text-[var(--text-dim)]">
                            {formatMemoryMb(ds.bootPeak.pss)}
                          </td>
                          <td className="px-3 py-3 text-right text-[var(--text-dim)]">
                            {ds.bootPeak.cpu.toFixed(1)}%
                          </td>
                          <td className="py-3 pl-3 text-right text-[var(--text-dim)]">
                            {formatMetricValue(ds.bootPeak.lagP99, "ms")}
                            {lagSuffix}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <details open className="group mt-5 border-t border-white/8 pt-4">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 font-mono text-[10px] tracking-[0.16em] text-[var(--text-dim)] uppercase transition-colors hover:text-[var(--text-bright)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand-indigo)] [&::-webkit-details-marker]:hidden">
                <span>Methodology, caveats &amp; excluded libraries</span>
                <span aria-hidden className="inline-block transition-transform group-open:rotate-180">
                  ▾
                </span>
              </summary>
              <dl className="mt-3 border-t border-white/8">
                {METHODOLOGY_DETAILS.map(([term, value]) => (
                  <div
                    key={term}
                    className="grid grid-cols-[6.5rem_1fr] items-baseline gap-3 border-b border-white/8 py-2.5 sm:grid-cols-[9rem_1fr]"
                  >
                    <dt className="font-mono text-[10px] tracking-[0.14em] text-[var(--text-dim)] uppercase">
                      {term}
                    </dt>
                    <dd className="text-xs leading-relaxed text-[var(--text-dim)]">{value}</dd>
                  </div>
                ))}
              </dl>

              <p className="mt-4 font-mono text-[10px] tracking-[0.16em] text-[var(--text-dim)] uppercase">
                Not benchmarked
              </p>
              <dl className="mt-2 border-t border-white/8">
                {EXCLUDED_LIBRARIES.map(([name, reason]) => (
                  <div
                    key={name}
                    className="grid grid-cols-[6.5rem_1fr] items-baseline gap-3 border-b border-white/8 py-2.5 sm:grid-cols-[9rem_1fr]"
                  >
                    <dt className="font-mono text-[10px] tracking-[0.14em] text-[var(--text-bright)] uppercase">
                      {name}
                    </dt>
                    <dd className="text-xs leading-relaxed text-[var(--text-dim)]">{reason}</dd>
                  </div>
                ))}
              </dl>
            </details>
          </div>
        </section>
      </div>
    </div>
  );
}

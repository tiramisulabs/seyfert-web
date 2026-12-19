import fs from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const rawRoot = path.join(root, "data", "bench", "288s");
const publicRoot = path.join(root, "public", "bench", "288s");

const RUNTIMES = ["node", "bun"];
const PROFILES = ["minimal", "parity"];
const LIBRARIES = [
  { key: "seyfert", filePrefix: "seyfert", name: "Seyfert", version: "6.1.0", parityVersion: "6.2.1" },
  {
    key: "seyfert_aot",
    filePrefix: "seyfert",
    name: "Seyfert AOT",
    version: "6.2.1 · Bun 1.5",
    runtimes: ["bun"],
    rawRuntime: "bun-1.5-aot",
  },
  { key: "detritus_client", filePrefix: "detritus-client", name: "Detritus", version: "1.0.0-rc.1" },
  { key: "eris", filePrefix: "eris", name: "Eris", version: "0.18.0" },
  { key: "oceanic_js", filePrefix: "oceanic_js", name: "Oceanic", version: "1.15.0" },
  { key: "discord_js", filePrefix: "discord_js", name: "discord.js", version: "14.28.1" },
];

const BUCKET_SIZE = 2; // 2 × 5s = 10s buckets (~84 points over 14m)
const toMb = (bytes) => Number((bytes / (1024 * 1024)).toFixed(1));
const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const median = (arr) => {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  const mid = s.length / 2;
  return (s[Math.floor(mid)] + s[Math.ceil(mid) - 1]) / 2;
};

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

await fs.mkdir(publicRoot, { recursive: true });

for (const runtime of RUNTIMES) {
  await fs.mkdir(path.join(publicRoot, runtime), { recursive: true });

  for (const profile of PROFILES) {
    for (const lib of LIBRARIES) {
      if (lib.runtimes && !lib.runtimes.includes(runtime)) continue;
      // discord.js cannot disable channels or roles, so its minimal run IS the parity run.
      const useParityFile = profile === "parity" && lib.key !== "discord_js";
      const fileSuffix = useParityFile ? "-parity" : "";
      const outSuffix = profile === "parity" ? "-parity" : "";
      const sourceRuntime = lib.rawRuntime ?? runtime;
      const version = profile === "parity" && lib.parityVersion ? lib.parityVersion : lib.version;

      const jsonlPath = path.join(rawRoot, sourceRuntime, `${lib.filePrefix}-288s-8spw${fileSuffix}.jsonl`);
      const summaryPath = path.join(rawRoot, sourceRuntime, `${lib.filePrefix}-288s-8spw${fileSuffix}.summary.json`);

      const rawLines = (await fs.readFile(jsonlPath, "utf8"))
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => JSON.parse(l));
      const summary = JSON.parse(await fs.readFile(summaryPath, "utf8"));

      const buckets = chunk(rawLines, BUCKET_SIZE);
      const timeSec = [];
      const pss = [];
      const rss = [];
      const heapUsed = [];
      const cpu = [];
      const lagP99 = [];

      for (const b of buckets) {
        timeSec.push(Math.round(avg(b.map((r) => r.elapsedMs)) / 1000));
        pss.push(toMb(avg(b.map((r) => r.procPss))));
        rss.push(toMb(avg(b.map((r) => r.procRss))));
        heapUsed.push(toMb(avg(b.map((r) => r.heapUsed))));
        cpu.push(Number(avg(b.map((r) => r.cpuPct)).toFixed(1)));
        lagP99.push(Number(avg(b.map((r) => r.elLagP99AvgMs)).toFixed(2)));
      }

      const steadyRows = rawLines.filter((r) => r.phase === "steady");
      const steadyMedian = {
        pss: toMb(median(steadyRows.map((r) => r.procPss))),
        rss: toMb(median(steadyRows.map((r) => r.procRss))),
        heapUsed: toMb(median(steadyRows.map((r) => r.heapUsed))),
        cpu: Number(median(steadyRows.map((r) => r.cpuPct)).toFixed(1)),
        lagP99: Number(median(steadyRows.map((r) => r.elLagP99AvgMs)).toFixed(2)),
      };

      const output = {
        library: lib.key,
        name: lib.name,
        version,
        runtime,
        cacheProfile: profile,
        bootTimeSec: Math.round((summary.bootTimeMs ?? 95000) / 1000),
        guildsCached: summary.maxGuildsCached,
        eventsSent: summary.replayer?.events_sent ?? 0,
        crashedWorkers: summary.crashedWorkers,
        resumes: summary.replayer?.resumes_total ?? 0,
        zombies: summary.replayer?.zombie_timeouts ?? 0,
        steadyMedian,
        bootPeak: {
          pss: toMb(summary.boot.peakPssBytes),
          rss: toMb(summary.boot.peakRssBytes),
          cpu: summary.boot.peakCpuPct,
          lagP99: summary.boot.maxElLagP99Ms,
        },
        timeSec,
        pss,
        rss,
        heapUsed,
        cpu,
        lagP99,
      };

      await fs.writeFile(
        path.join(publicRoot, runtime, `${lib.key}${outSuffix}.json`),
        JSON.stringify(output, null, 2) + "\n",
      );
    }
  }
}

console.log("Generated public/bench/288s/{node,bun}/*.json (minimal + parity)");

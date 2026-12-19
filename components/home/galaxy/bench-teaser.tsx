import Link from "next/link";
import * as motion from "motion/react-client";
import { GeistMono } from "geist/font/mono";
import { ArmLabel } from "./arm-label";
import { formatMemoryMb } from "@/lib/benchmark";
import seyfert from "@/public/bench/288s/node/seyfert.json";
import detritus from "@/public/bench/288s/node/detritus_client.json";
import eris from "@/public/bench/288s/node/eris.json";
import oceanic from "@/public/bench/288s/node/oceanic_js.json";
import discord from "@/public/bench/288s/node/discord_js.json";
import bunSeyfertAot from "@/public/bench/288s/bun/seyfert_aot.json";
import bunDiscord from "@/public/bench/288s/bun/discord_js.json";

// Luminosity, read like an instrument: spectrometer-style plot of steady-state
// median PSS across 288 shards (36 workers × 8, 281,374 guilds) on Node.js 22.

const BARS = [
    { name: "seyfert", mb: seyfert.steadyMedian.pss, accent: true },
    { name: "detritus", mb: detritus.steadyMedian.pss, accent: false },
    { name: "eris", mb: eris.steadyMedian.pss, accent: false },
    { name: "oceanic", mb: oceanic.steadyMedian.pss, accent: false },
    { name: "discord.js", mb: discord.steadyMedian.pss, accent: false },
] as const;

const MAX = 25 * 1024; // 25 GB ceiling, in MB
const MULTIPLIER = (discord.steadyMedian.pss / seyfert.steadyMedian.pss).toFixed(2);
const AOT_MULTIPLIER = (bunDiscord.steadyMedian.pss / bunSeyfertAot.steadyMedian.pss).toFixed(1);
const TICKS = [0, 5, 10, 15, 20, 25] as const;

export function BenchTeaser() {
    return (
        <section className="grid grid-cols-1 gap-12 lg:grid-cols-12 lg:gap-x-16">
            {/* masthead — offset left rail */}
            <div className="flex flex-col gap-6 lg:col-span-4">
                <ArmLabel index="04" name="Luminosity" />
                <h2 className="text-balance text-4xl font-semibold leading-[1.05] tracking-[-0.02em]">
                    Shine brighter,{" "}
                    <span className="text-[var(--brand-indigo)]">burn less</span>
                </h2>
                <p className="max-w-[42ch] text-[15px] leading-relaxed text-[var(--text-dim)]">
                    {formatMemoryMb(seyfert.steadyMedian.pss)} where discord.js needs {formatMemoryMb(discord.steadyMedian.pss)} —{" "}
                    <span className="text-[var(--text-bright)]">
                        {MULTIPLIER}× lighter
                    </span>{" "}
                    across 288 shards and 281,374 guilds.
                </p>
                <Link
                    href="/benchmark"
                    className={`${GeistMono.className} inline-flex min-h-11 w-fit items-center text-[11px] tracking-[0.25em] text-[var(--text-dim)] underline-offset-4 hover:text-[var(--text-bright)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand-indigo)]`}
                >
                    FULL MEASUREMENTS ↗
                </Link>
            </div>

            {/* the readout */}
            <div className="lg:col-span-8 lg:col-start-5">
                {/* exact percentage-aligned tick scale matching w-24 + gap-4 left (ml-28) and gap-4 + w-20 right (mr-24) */}
                <div aria-hidden className="relative mb-3 hidden h-5 sm:ml-28 sm:mr-24 sm:block">
                    {TICKS.map((t) => {
                        const pct = (t / 25) * 100;
                        const tx = t === 0 ? "0%" : t === 25 ? "-100%" : "-50%";
                        return (
                            <span
                                key={t}
                                className={`${GeistMono.className} absolute top-0 whitespace-nowrap text-[9px] tracking-[0.12em] text-[var(--text-dim)]`}
                                style={{ left: `${pct}%`, transform: `translateX(${tx})` }}
                            >
                                {t === 0 ? "0" : `${t} GB`}
                            </span>
                        );
                    })}
                    {TICKS.map((t) => (
                        <span
                            key={`m-${t}`}
                            className="absolute bottom-0 h-1.5 w-px bg-white/15"
                            style={{ left: `${(t / 25) * 100}%` }}
                        />
                    ))}
                </div>

                <div className="flex flex-col">
                    {BARS.map((b, i) => (
                        <div key={b.name} className="group flex items-center gap-3 border-b border-white/8 py-4 first:border-t sm:gap-4">
                            <span className={`${GeistMono.className} w-20 shrink-0 text-right text-[11px] tracking-[0.04em] sm:w-24 sm:tracking-[0.1em] ${b.accent ? "text-[var(--brand-indigo)]" : "text-[var(--text-dim)]"}`}>
                                {b.name}
                            </span>
                            <div className="relative h-2 flex-1">
                                <div className="absolute inset-0 bg-white/[0.03]" />
                                <motion.div
                                    className={
                                        b.accent
                                            ? "bench-fill absolute inset-y-0 left-0 origin-left bg-gradient-to-r from-[var(--brand-indigo)] to-[var(--brand-purple)]"
                                            : "bench-fill absolute inset-y-0 left-0 origin-left bg-white/10 transition-colors duration-300 group-hover:bg-white/15"
                                    }
                                    style={{ width: `${Math.min(100, (b.mb / MAX) * 100)}%` }}
                                    initial={{ scaleX: 0 }}
                                    whileInView={{ scaleX: 1 }}
                                    viewport={{ once: true, margin: "-60px" }}
                                    transition={{
                                        duration: 0.9,
                                        delay: 0.15 + i * 0.08,
                                        ease: [0.22, 1, 0.36, 1],
                                    }}
                                />
                            </div>
                            <span className={`${GeistMono.className} w-18 shrink-0 text-right text-[11px] tabular-nums sm:w-20 ${b.accent ? "text-[var(--brand-indigo)]" : "text-[var(--text-dim)]"}`}>
                                {formatMemoryMb(b.mb)}
                            </span>
                        </div>
                    ))}
                </div>

                <div className={`${GeistMono.className} mt-3 flex flex-wrap items-center gap-3 text-[10px] tracking-[0.16em] text-[var(--text-dim)]`}>
                    <span className="text-[var(--brand-indigo)]">◆ THIS FRAMEWORK</span>
                    <span>STEADY MEDIAN PSS · 288 SHARDS (36×8) · 281,374 GUILDS · NODE 22 · NO SMART FRIDGES REQUIRED</span>
                    <Link
                        href="/benchmark"
                        className="underline-offset-2 hover:text-[var(--text-bright)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand-indigo)]"
                    >
                        RAW DATA ↗
                    </Link>
                </div>

                <div className={`${GeistMono.className} mt-2 flex flex-wrap items-center gap-3 text-[10px] tracking-[0.16em] text-[var(--text-dim)]`}>
                    <span className="text-[var(--brand-purple)]">◆ FIRST-CLASS BUN AOT</span>
                    <span>
                        {formatMemoryMb(bunSeyfertAot.steadyMedian.pss)} ON BUN 1.5 AOT ({AOT_MULTIPLIER}× LIGHTER THAN DISCORD.JS)
                    </span>
                    <Link
                        href="/docs/recipes/bun-compile"
                        className="underline-offset-2 hover:text-[var(--text-bright)] hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand-purple)]"
                    >
                        BUN SEYFERT COMPILE ↗
                    </Link>
                </div>

            </div>
        </section>
    );
}

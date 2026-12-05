"use client";

import { useState } from "react";
import { Bar, Chart, Count, Roll, Stage, chartPoints, type Act, type Layout } from "@/components/stageshow/kit";
import { formatElapsedSec, formatMemoryMb } from "@/lib/benchmark";
import "@/components/stageshow/seyfert.css";
import "./scrub.css";

// The /benchmark memory panel, scrubbed. Two PSS lines from the same 288-shard
// run (Node.js 22, 36 workers × 8, 10s averaged buckets): Seyfert low in amber,
// discord.js high in gray.

export type BenchSeries = {
    timeSec: number[];
    seyfert: number[];
    discord: number[];
    /** steady-state median PSS in MB, matching /benchmark and the landing */
    median: { seyfert: number; discord: number };
};

type S = { i: number | null; x: number | null };

/** the plot's top, in MB: 26 GB over discord.js's 23.6 GB peak */
const MAX = 26 * 1024;
const GRID = [20 * 1024, 10 * 1024, 0];
const PLOT = { wide: { width: 540, height: 216 }, compact: { width: 254, height: 150 } };
/** the pointer lands right after the 95s boot completes (idx 9 = 1m 38s) */
const START = 9;

const formatMem = (n: number) => formatMemoryMb(n);
const at = (x: number, y: number) => ({ transform: `translate(${x}px, ${y}px)` });

function makeScript(data: BenchSeries) {
    const last = data.seyfert.length - 1;
    const startIdx = Math.min(START, last);
    return async function script(a: Act<S>) {
        await a.wait(1500);
        const box = a.rect("plot");
        const plot = PLOT[a.layout];
        const pts = chartPoints({ data: data.seyfert, width: box.width, height: plot.height, dot: false, max: MAX });
        const ptAt = (i: number) => ({
            x: box.x + pts[i].x,
            y: box.y + Math.max(8, Math.min(box.height - 8, pts[i].y - 14)),
        });
        a.mark("hover");
        await a.move(ptAt(startIdx), { duration: 800 });
        a.put({ i: startIdx, x: pts[startIdx].x });
        await a.wait(900);
        a.mark("scrub");
        await a.move(ptAt(last), {
            duration: 2800,
            path: (e, from, to) => ({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e }),
            onMove: (pt) => {
                const x = Math.max(0, Math.min(box.width, pt.x - box.x));
                let near = 0;
                for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i].x - x) < Math.abs(pts[near].x - x)) near = i;
                a.put({ i: near, x });
            },
        });
        a.put({ i: last, x: pts[last].x });
        a.mark("rest");
        await a.wait(2600);
    };
}

function yOn(path: SVGPathElement | null | undefined, x: number) {
    if (!path) return null;
    let lo = 0;
    let hi = path.getTotalLength();
    for (let k = 0; k < 24; k++) {
        const mid = (lo + hi) / 2;
        if (path.getPointAtLength(mid).x < x) lo = mid;
        else hi = mid;
    }
    return path.getPointAtLength(hi).y;
}

function Header({ layout }: { layout: Layout }) {
    return (
        <div className="bs-head">
            <div className="bs-head__copy">
                <div className="bs-title">Memory usage</div>
                <div className="bs-sub">{layout === "wide" ? "PSS · 288 shards (36 workers × 8)" : "PSS · 288 shards · Node.js"}</div>
            </div>
            {layout === "wide" && (
                <div className="bs-seg" aria-hidden>
                    <span data-on>Node.js 22</span>
                    <span>Bun 1.4</span>
                </div>
            )}
        </div>
    );
}

function Figure({ lib, name, value }: { lib: "seyfert" | "discord"; name: string; value: number }) {
    return (
        <div className="bs-fig" data-lib={lib}>
            <span className="bs-fig__name">
                <span className="bs-swatch" />
                {name}
            </span>
            <span className="bs-fig__value">
                <Count value={value} format={formatMem} duration={280} stagger={24} />
            </span>
        </div>
    );
}

export default function BenchScrub({ data }: { data: BenchSeries }) {
    const [plotEl, setPlotEl] = useState<HTMLDivElement | null>(null);
    const last = data.seyfert.length - 1;
    const startIdx = Math.min(START, last);
    const script = makeScript(data);
    const clock = (idx: number) => formatElapsedSec(data.timeSec[idx] ?? 0);

    return (
        <Stage<S>
            width={960}
            height={430}
            compact={{ below: 720, width: 358, height: 470 }}
            initial={{ i: null, x: null }}
            poster={{ i: last, x: null }}
            script={script}
            play="once"
            theme="dark"
            cursor={{ at: { wide: { x: 200, y: 360 }, compact: { x: 300, y: 150 } } }}
            className="sy bs"
        >
            {(s, _rect, layout) => {
                const plot = PLOT[layout];
                const sey = chartPoints({ data: data.seyfert, width: plot.width, height: plot.height, dot: false, max: MAX });
                const djs = chartPoints({ data: data.discord, width: plot.width, height: plot.height, dot: false, max: MAX });
                const on = s.i !== null;
                const i = s.i ?? startIdx;
                const hx = s.x ?? sey[i].x;
                const lines = plotEl?.querySelectorAll<SVGPathElement>(".ss-chart__line");
                const ys = yOn(lines?.[0], hx) ?? sey[i].y;
                const yd = yOn(lines?.[1], hx) ?? djs[i].y;
                const gap = Math.max(0, data.discord[i] - data.seyfert[i]);
                const ticks = [0, Math.round(last / 2), last];
                return (
                    <div className="bs-panel">
                        <Header layout={layout} />
                        <div className="bs-body">
                            <div className="bs-read">
                                <div className="bs-when">
                                    <Roll variant="fade">{on ? `At ${clock(i)}` : "Steady median · 288 shards"}</Roll>
                                </div>
                                <div className="bs-figs">
                                    {layout === "wide" && <Figure lib="discord" name="discord.js" value={on ? data.discord[i] : data.median.discord} />}
                                    <Figure lib="seyfert" name="Seyfert" value={on ? data.seyfert[i] : data.median.seyfert} />
                                    {layout === "compact" && <Figure lib="discord" name="discord.js" value={on ? data.discord[i] : data.median.discord} />}
                                </div>
                            </div>
                            <div className="bs-chart" aria-hidden="true">
                                <div className="bs-grid" style={{ height: plot.height }}>
                                    {GRID.map((v) => (
                                        <span key={v} className="bs-grid__label" style={{ top: (1 - v / MAX) * (plot.height - 2) + 1 }}>
                                            {v === 0 ? "0" : `${v / 1024} GB`}
                                        </span>
                                    ))}
                                </div>
                                <div ref={setPlotEl} className="bs-plot" data-target="plot" data-cursor="crosshair" style={{ width: plot.width, height: plot.height }}>
                                    {GRID.map((v) => (
                                        <span key={v} className="bs-rule" style={{ top: Math.round((1 - v / MAX) * (plot.height - 2) + 1) }} />
                                    ))}
                                    <Chart data={data.seyfert} width={plot.width} height={plot.height} dot={false} max={MAX} className="bs-line bs-line--seyfert" />
                                    <Chart data={data.discord} width={plot.width} height={plot.height} dot={false} max={MAX} area={false} className="bs-line bs-line--discord" />
                                    <span className="bs-hair" data-on={on || undefined} style={at(hx, 0)} />
                                    <span className="bs-span" data-on={on || undefined} style={{ ...at(hx, yd), height: Math.max(0, ys - yd) }} />
                                    <span className="bs-tag" data-on={on || undefined} data-flip={hx < 105 || undefined} style={at(hx, (ys + yd) / 2)}>
                                        <Count value={gap} format={(n) => `−${formatMem(n)}`} duration={280} stagger={24} />
                                    </span>
                                    <span className="bs-dot bs-dot--discord" data-on={on || undefined} style={at(hx, yd)} />
                                    <span className="bs-dot bs-dot--seyfert" data-on={on || undefined} style={at(hx, ys)} />
                                </div>
                                <div className="bs-axis" style={{ width: plot.width }}>
                                    {ticks.map((t) => (
                                        <span key={t} style={{ left: sey[t].x }}>
                                            {clock(t)}
                                        </span>
                                    ))}
                                </div>
                            </div>
                        </div>
                        <div className="bs-foot" aria-hidden>
                            {[64, 88, 52, 76].map((w, k) => (
                                <span key={k} className="bs-foot__cell">
                                    <Bar w={Math.round(w * 0.6)} h={5} tone={2} />
                                    <Bar w={w} h={8} tone={3} />
                                </span>
                            ))}
                        </div>
                    </div>
                );
            }}
        </Stage>
    );
}

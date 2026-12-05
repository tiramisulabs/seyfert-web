import BenchScrub, { type BenchSeries } from "@/components/stage-demos/bench-scrub";
import { DemoFrame } from "@/components/stage-demos/frame";
import seyfert from "@/public/bench/288s/node/seyfert.json";
import discord from "@/public/bench/288s/node/discord_js.json";

// The run /benchmark shows by default: Node.js 22, PSS across 288 shards (36 workers × 8).
const data: BenchSeries = {
    timeSec: seyfert.timeSec,
    seyfert: seyfert.pss,
    discord: discord.pss,
    median: { seyfert: seyfert.steadyMedian.pss, discord: discord.steadyMedian.pss },
};

export default function Page() {
    return (
        <DemoFrame id="bench-scrub" index={4} title="Memory you can scrub" where="stage demo · 288-shard PSS curve (Node.js 22)">
            <BenchScrub data={data} />
        </DemoFrame>
    );
}

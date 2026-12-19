import type { Metadata } from "next";
import type { ReactNode } from "react";

// the page is a client component, so its metadata lives here
export const metadata: Metadata = {
    title: "288-Shard Benchmark | Seyfert",
    description:
        "Seyfert (including first-class Bun 1.5 AOT), Detritus, Eris, Oceanic, and discord.js replaying the same 288-shard, 281,374-guild production capture across 36 workers on Node.js 22, Bun 1.4, and Bun 1.5 AOT.",
    alternates: { canonical: "/benchmark" },
};

export default function Layout({ children }: { children: ReactNode }) {
    return children;
}

'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { useTheme } from 'next-themes';
import { GeistMono } from 'geist/font/mono';
import { Check, Copy, Maximize2, Minimize2, Minus, Plus, RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import './mermaid.css';

type RenderedDiagram = {
  svg: string;
  bindFunctions?: (element: Element) => void;
};

type View = { x: number; y: number; scale: number };

const MIN_SCALE = 0.4;
const MAX_SCALE = 4;
const RESET_VIEW: View = { x: 0, y: 0, scale: 1 };

let mermaidPromise: Promise<typeof import('mermaid')> | undefined;

function loadMermaid() {
  mermaidPromise ??= import('mermaid');
  return mermaidPromise;
}

// Mermaid derives tints from these, so they must be hex. Brand indigo/purple
// only: the amber/copper astro family is reserved for the cosmos.
const THEMES = {
  dark: {
    darkMode: true,
    background: '#0a0e18',
    primaryColor: '#141935',
    primaryBorderColor: '#3a3f73',
    primaryTextColor: '#e7e9f6',
    secondaryColor: '#151936',
    tertiaryColor: '#0c1020',
    lineColor: '#4d5384',
    textColor: '#c9cce0',
    clusterBkg: '#0d1122',
    clusterBorder: '#252a47',
    edgeLabelBackground: '#0a0e18',
    titleColor: '#8e95d8',
    actorBkg: '#141935',
    actorBorder: '#3a3f73',
    actorTextColor: '#e7e9f6',
    actorLineColor: '#2e3358',
    signalColor: '#8e95d8',
    signalTextColor: '#d6d9ef',
    labelBoxBkgColor: '#11152a',
    labelBoxBorderColor: '#3a3f73',
    labelTextColor: '#e7e9f6',
    loopTextColor: '#c9cce0',
    noteBkgColor: '#1a1534',
    noteBorderColor: '#5b4a9e',
    noteTextColor: '#e7e2fa',
    activationBkgColor: '#1d2244',
    activationBorderColor: '#818cf8',
    sequenceNumberColor: '#05070d',
  },
  light: {
    darkMode: false,
    background: '#ffffff',
    primaryColor: '#ffffff',
    primaryBorderColor: '#c3c7ee',
    primaryTextColor: '#1c1f33',
    secondaryColor: '#f1f2fd',
    tertiaryColor: '#f7f8fe',
    lineColor: '#9aa0cc',
    textColor: '#3a3d55',
    clusterBkg: '#f7f8fe',
    clusterBorder: '#e0e3f6',
    edgeLabelBackground: '#ffffff',
    titleColor: '#5b61b0',
    actorBkg: '#ffffff',
    actorBorder: '#c3c7ee',
    actorTextColor: '#1c1f33',
    actorLineColor: '#d5d8f2',
    signalColor: '#6066b8',
    signalTextColor: '#2b2e47',
    labelBoxBkgColor: '#ffffff',
    labelBoxBorderColor: '#c3c7ee',
    labelTextColor: '#1c1f33',
    loopTextColor: '#3a3d55',
    noteBkgColor: '#f4f0ff',
    noteBorderColor: '#cdbcf7',
    noteTextColor: '#2d2350',
    activationBkgColor: '#eef0ff',
    activationBorderColor: '#6366f1',
    sequenceNumberColor: '#ffffff',
  },
} as const;

const KIND_LABELS: Record<string, string> = {
  flowchart: 'flow',
  graph: 'flow',
  sequenceDiagram: 'sequence',
  stateDiagram: 'state',
  'stateDiagram-v2': 'state',
  classDiagram: 'class',
  erDiagram: 'entity',
};

function describe(chart: string) {
  const firstLine = chart.trim().split('\n', 1)[0]?.trim() ?? '';
  const kind = firstLine.split(/\s+/, 1)[0] ?? '';
  const title = /^\s*accTitle\s*:\s*(.+)$/m.exec(chart)?.[1]?.trim();
  return { kind: KIND_LABELS[kind] ?? (kind || 'diagram'), traceable: kind === 'flowchart' || kind === 'graph', title };
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/**
 * Wires hover/focus tracing into a rendered flowchart: the active node, its
 * direct neighbours and the edges between them stay lit while everything else
 * dims. Mermaid encodes edges as `L_<start>_<end>_<n>`; node ids can contain
 * underscores, so the split is resolved against the set of rendered node ids.
 */
function bindTracing(svg: SVGSVGElement) {
  const prefix = `${svg.id}-flowchart-`;
  const nodes = new Map<string, SVGGElement>();
  for (const node of svg.querySelectorAll<SVGGElement>('g.node')) {
    if (!node.id.startsWith(prefix)) continue;
    nodes.set(node.id.slice(prefix.length).replace(/-\d+$/, ''), node);
  }

  type Edge = { from: string; to: string; parts: Element[] };
  const edges: Edge[] = [];
  for (const path of svg.querySelectorAll<SVGPathElement>('path.flowchart-link')) {
    const raw = path.dataset.id?.match(/^L_(.+)_\d+$/)?.[1];
    if (!raw) continue;
    let resolved: Pick<Edge, 'from' | 'to'> | undefined;
    for (let i = raw.indexOf('_'); i !== -1; i = raw.indexOf('_', i + 1)) {
      const from = raw.slice(0, i);
      const to = raw.slice(i + 1);
      if (nodes.has(from) && nodes.has(to)) {
        resolved = { from, to };
        break;
      }
    }
    if (!resolved) continue;
    const labels = svg.querySelectorAll(`g.edgeLabel [data-id="${CSS.escape(path.dataset.id!)}"]`);
    edges.push({ ...resolved, parts: [path, ...[...labels].map((label) => label.closest('g.edgeLabel') ?? label)] });
  }

  if (edges.length === 0) return () => {};

  const lit = new Set<Element>();
  const clear = () => {
    for (const element of lit) element.classList.remove('is-lit', 'is-source');
    lit.clear();
    svg.removeAttribute('data-tracing');
  };

  const trace = (id: string) => {
    clear();
    const origin = nodes.get(id);
    if (!origin) return;
    origin.classList.add('is-lit', 'is-source');
    lit.add(origin);
    for (const edge of edges) {
      if (edge.from !== id && edge.to !== id) continue;
      const other = nodes.get(edge.from === id ? edge.to : edge.from);
      for (const element of [...edge.parts, ...(other ? [other] : [])]) {
        element.classList.add('is-lit');
        lit.add(element);
      }
    }
    svg.setAttribute('data-tracing', '');
  };

  const cleanups: Array<() => void> = [];
  for (const [id, node] of nodes) {
    const label = node.textContent?.replace(/\s+/g, ' ').trim();
    node.setAttribute('tabindex', '0');
    node.setAttribute('role', 'button');
    if (label) node.setAttribute('aria-label', `${label}: highlight connections`);
    const enter = () => trace(id);
    node.addEventListener('pointerenter', enter);
    node.addEventListener('pointerleave', clear);
    node.addEventListener('focus', enter);
    node.addEventListener('blur', clear);
    cleanups.push(() => {
      node.removeEventListener('pointerenter', enter);
      node.removeEventListener('pointerleave', clear);
      node.removeEventListener('focus', enter);
      node.removeEventListener('blur', clear);
    });
  }

  return () => {
    clear();
    for (const cleanup of cleanups) cleanup();
  };
}

function ToolButton({
  label,
  onClick,
  children,
  disabled,
}: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex size-7 items-center justify-center rounded-md text-fd-muted-foreground transition-colors duration-200 hover:bg-fd-accent hover:text-fd-foreground focus-visible:outline-2 focus-visible:outline-fd-primary disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-3.5"
    >
      {children}
    </button>
  );
}

export function Mermaid({ chart }: { chart: string }) {
  const id = `mermaid-${useId().replaceAll(':', '')}`;
  const { resolvedTheme } = useTheme();
  const figureRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ pointer: number; x: number; y: number } | null>(null);
  const [mounted, setMounted] = useState(false);
  const [diagram, setDiagram] = useState<RenderedDiagram>();
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [view, setView] = useState<View>(RESET_VIEW);

  const source = useMemo(() => chart.replaceAll('\\n', '\n'), [chart]);
  const meta = useMemo(() => describe(source), [source]);
  // A fresh `{ __html }` object makes React rewrite innerHTML on every render
  // (zoom, pan, reveal), which would drop the listeners bound below.
  const markup = useMemo(() => (diagram ? { __html: diagram.svg } : undefined), [diagram]);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;

    let cancelled = false;
    setDiagram(undefined);
    setError(false);

    void loadMermaid()
      .then(async ({ default: mermaid }) => {
        const dark = resolvedTheme === 'dark';
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: 'strict',
          theme: 'base',
          fontFamily: getComputedStyle(document.body).fontFamily,
          themeVariables: { ...(dark ? THEMES.dark : THEMES.light), fontSize: '14px' },
          flowchart: { padding: 14, nodeSpacing: 36, rankSpacing: 44, curve: 'basis' },
          sequence: { actorMargin: 56, messageMargin: 36 },
        });

        const result = await mermaid.render(id, source);
        if (!cancelled) setDiagram(result);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [source, id, mounted, resolvedTheme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!diagram || !canvas) return;
    diagram.bindFunctions?.(canvas);
    const svg = canvas.querySelector('svg');
    if (!svg) return;
    svg.querySelectorAll('g.node, g.cluster, g.actor, rect.actor').forEach((element, index) => {
      (element as SVGElement).style.setProperty('--i', String(Math.min(index, 16)));
    });
    return meta.traceable ? bindTracing(svg) : undefined;
  }, [diagram, meta.traceable]);

  // Reveal once the figure scrolls into view so the entrance is actually seen.
  useEffect(() => {
    const figure = figureRef.current;
    if (!diagram || !figure || revealed) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setRevealed(true);
          observer.disconnect();
        }
      },
      { rootMargin: '-60px 0px' },
    );
    observer.observe(figure);
    return () => observer.disconnect();
  }, [diagram, revealed]);

  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener('keydown', onKey);
    };
  }, [expanded]);

  const zoomBy = useCallback((factor: number) => {
    setView((current) => ({ ...current, scale: clamp(current.scale * factor, MIN_SCALE, MAX_SCALE) }));
  }, []);

  const toggleExpanded = useCallback(() => {
    setExpanded((value) => !value);
    setView(RESET_VIEW);
  }, []);

  const copySource = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(source);
    } catch {
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }, [source]);

  // Plain wheel scrolls the page inline; zoom needs ctrl/⌘ unless expanded.
  // React attaches wheel listeners as passive, so preventDefault needs a
  // native listener.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const onWheel = (event: WheelEvent) => {
      if (!expanded && !event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomBy(event.deltaY < 0 ? 1.12 : 1 / 1.12);
    };
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, [diagram, expanded, zoomBy]);

  const pannable = expanded || view.scale !== 1;

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pannable || event.button !== 0) return;
    if ((event.target as Element).closest('g.node')) return;
    dragRef.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    setView((current) => ({ ...current, x: current.x + dx, y: current.y + dy }));
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointer === event.pointerId) dragRef.current = null;
  };

  if (!mounted || (!diagram && !error)) {
    return (
      <div
        aria-hidden="true"
        data-mermaid-diagram="loading"
        className="seyfert-diagram not-prose my-6 h-56 animate-pulse rounded-xl border border-fd-border bg-fd-muted/30"
      />
    );
  }

  if (error) {
    return (
      <div
        data-mermaid-diagram="error"
        className="not-prose my-6 overflow-x-auto rounded-xl border border-fd-border bg-fd-card p-4"
      >
        <p className="mb-3 text-sm font-medium text-fd-muted-foreground">
          This diagram could not be rendered. Its source is shown below.
        </p>
        <pre className="m-0 text-xs leading-relaxed">{chart}</pre>
      </div>
    );
  }

  const changed = view.scale !== 1 || view.x !== 0 || view.y !== 0;

  return (
    <>
      {expanded && (
        <div aria-hidden="true" className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" onClick={toggleExpanded} />
      )}
      <figure
        ref={figureRef}
        data-mermaid-diagram="rendered"
        data-revealed={revealed || undefined}
        data-expanded={expanded || undefined}
        role={expanded ? 'dialog' : undefined}
        aria-modal={expanded || undefined}
        aria-label={expanded ? meta.title ?? 'Diagram' : undefined}
        className={cn(
          GeistMono.variable,
          'seyfert-diagram not-prose my-6 flex flex-col overflow-hidden rounded-xl border border-fd-border bg-fd-card',
          expanded && 'fixed inset-3 z-50 my-0 shadow-2xl sm:inset-6',
        )}
      >
        <figcaption
          className={cn(
            GeistMono.className,
            'flex min-h-10 items-center gap-3 border-b border-fd-border px-3 text-[10.5px] uppercase tracking-[0.18em] text-fd-muted-foreground',
          )}
        >
          <span className="inline-flex shrink-0 items-center gap-2 text-fd-primary">
            <span aria-hidden className="seyfert-diagram__beacon size-1.5 rounded-full bg-current" />
            {meta.kind}
          </span>
          {meta.title && <span className="truncate normal-case tracking-[0.04em]">{meta.title}</span>}
          <span className="ms-auto flex shrink-0 items-center gap-0.5">
            <ToolButton label="Zoom out" onClick={() => zoomBy(1 / 1.25)} disabled={view.scale <= MIN_SCALE}>
              <Minus />
            </ToolButton>
            <span aria-live="polite" className="w-10 text-center tabular-nums tracking-normal">
              {Math.round(view.scale * 100)}%
            </span>
            <ToolButton label="Zoom in" onClick={() => zoomBy(1.25)} disabled={view.scale >= MAX_SCALE}>
              <Plus />
            </ToolButton>
            <ToolButton label="Reset view" onClick={() => setView(RESET_VIEW)} disabled={!changed}>
              <RotateCcw />
            </ToolButton>
            <span aria-hidden className="mx-1 h-4 w-px bg-fd-border" />
            <ToolButton label={copied ? 'Copied' : 'Copy diagram source'} onClick={copySource}>
              {copied ? <Check className="text-fd-primary" /> : <Copy />}
            </ToolButton>
            <ToolButton label={expanded ? 'Exit full screen' : 'Full screen'} onClick={toggleExpanded}>
              {expanded ? <Minimize2 /> : <Maximize2 />}
            </ToolButton>
          </span>
        </figcaption>

        <div
          ref={stageRef}
          className={cn(
            'seyfert-diagram__stage relative flex-1 overflow-hidden',
            pannable && 'cursor-grab active:cursor-grabbing',
            expanded ? 'flex items-center justify-center' : 'px-4 py-6',
          )}
          style={{ touchAction: pannable ? 'none' : undefined }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onDoubleClick={(event) => {
            if (!(event.target as Element).closest('g.node')) setView(RESET_VIEW);
          }}
        >
          <div
            ref={canvasRef}
            className={cn(
              'seyfert-diagram__canvas origin-center transition-transform duration-150 ease-out',
              expanded && 'w-full',
            )}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
            dangerouslySetInnerHTML={markup}
          />
        </div>

        {meta.traceable && (
          <p
            className={cn(
              GeistMono.className,
              'hidden border-t border-fd-border px-3 py-2 text-[10.5px] tracking-[0.04em] text-fd-muted-foreground/80 sm:block',
            )}
          >
            {'// hover or focus a node to trace its connections'}
            {expanded ? ' · scroll to zoom · drag to pan · esc to close' : ' · ctrl + scroll to zoom'}
          </p>
        )}
      </figure>
    </>
  );
}

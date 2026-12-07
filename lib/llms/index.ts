import { llms, type InferPageType } from 'fumadocs-core/source';
import type { Node as PageTreeNode } from 'fumadocs-core/page-tree';
import { blogSource, guideSource } from '@/lib/source';
import { getSiteOrigin } from '@/lib/deployment';

type GuidePage = InferPageType<typeof guideSource>;
type BlogPage = InferPageType<typeof blogSource>;

const SUMMARY =
  'Seyfert is a TypeScript framework for Discord bots on Node.js and Bun. Its core has no runtime dependencies and covers the REST API, the gateway, sharding across workers, a configurable cache and typed application and prefix commands. Official plugins (`@slipher/*`) add Redis caching, HTTP interaction adapters, voice with DAVE, testing utilities and observability.';

const FACTS = [
  'Install: `npm install seyfert` (current major: 6). Supported runtimes: Node.js and Bun; Deno support was removed in v6.',
  'Command option types are inferred from their declaration: a required string option is `string` in the handler, an optional one is `string | undefined`.',
  'Typing the client, middlewares and locales relies on module augmentation (`declare module \'seyfert\'`), described in the "Understanding \'declare module\'" guide.',
  'Every cache resource can be disabled, filtered or backed by a custom adapter (memory, limited memory, worker or Redis).',
  'Source: https://github.com/tiramisulabs/seyfert · Package: https://www.npmjs.com/package/seyfert · Support: https://discord.com/invite/XNw2RZFzaP',
];

// Pages that only render interactive demos produce no useful text.
const DEMO_COMPONENT = /^[ \t]*<[A-Z]\w*Demo\b[^>]*\/>[ \t]*$/gm;

export function markdownUrl(url: string): string {
  return `${getSiteOrigin()}${url}.md`;
}

// Resolves site links the way the HTML page does, then points docs and blog
// pages at their Markdown versions so readers stay in plain text.
function absolutizeLinks(markdown: string, baseUrl: string): string {
  const origin = getSiteOrigin();

  return markdown.replace(/\]\(([^)\s]+)\)/g, (match, href: string) => {
    if (href.startsWith('#') || /^[a-z][a-z\d+.-]*:/i.test(href)) return match;

    const url = new URL(href, `${origin}${baseUrl}`);
    if (url.origin !== new URL(origin).origin) return match;

    // Blog slugs contain dots (`/blog/v6.1.0`), so only known file extensions
    // mark a link as a static asset rather than a page.
    const isPage =
      /^\/(?:docs|blog)(?:\/|$)/.test(url.pathname) &&
      !/\.(?:md|mdx|txt|json|xml|png|jpe?g|gif|webp|avif|svg|ico|mp4|webm)$/i.test(url.pathname);
    const path = isPage ? `${url.pathname.replace(/\/$/, '')}.md` : url.pathname;

    return `](${origin}${path}${url.search}${url.hash})`;
  });
}

function cleanMarkdown(markdown: string): string {
  return markdown.replace(DEMO_COMPONENT, '').replace(/\n{3,}/g, '\n\n').trim();
}

export async function getPageMarkdown(page: GuidePage | BlogPage): Promise<string> {
  const body = cleanMarkdown(await page.data.getText('processed'));
  const header = [`# ${page.data.title}`];

  if (page.data.description) header.push('', `> ${page.data.description}`);
  header.push('', `Source: ${getSiteOrigin()}${page.url}`);

  return `${header.join('\n')}\n\n${absolutizeLinks(body, page.url)}\n`;
}

function guidePagesInSidebarOrder(): GuidePage[] {
  const byUrl = new Map(guideSource.getPages().map((page) => [page.url, page]));
  const ordered: GuidePage[] = [];

  function visit(nodes: PageTreeNode[]) {
    for (const node of nodes) {
      if (node.type === 'page') {
        const page = byUrl.get(node.url);
        if (!page) continue;
        ordered.push(page);
        byUrl.delete(node.url);
      } else if (node.type === 'folder') {
        if (node.index) visit([node.index]);
        visit(node.children);
      }
    }
  }

  visit(guideSource.getPageTree().children);
  return [...ordered, ...byUrl.values()];
}

export function getLLMsIndex(): string {
  const docs = guideSource
    .getPageTree()
    .children.map((node) => llms(guideSource).indexNode(node))
    .join('\n');

  const releases = blogSource
    .getPages()
    .toSorted((a, b) => new Date(b.data.date).getTime() - new Date(a.data.date).getTime())
    .map((page) => {
      const date = new Date(page.data.date).toISOString().slice(0, 10);
      return `- [${page.data.title}](${markdownUrl(page.url)}): ${date}`;
    })
    .join('\n');

  return [
    '# Seyfert',
    '',
    `> ${SUMMARY}`,
    '',
    ...FACTS.map((fact) => `- ${fact}`),
    '',
    `The full documentation as a single file is available at ${getSiteOrigin()}/llms-full.txt. Every documentation page is also available as Markdown by appending \`.md\` to its URL.`,
    '',
    '## Docs',
    '',
    absolutizeLinks(docs, '/'),
    '',
    '## Release notes',
    '',
    'Release posts describe what changed in each version and how to upgrade. Posts for older majors describe APIs that may no longer exist.',
    '',
    releases,
    '',
    '## Optional',
    '',
    `- [API reference](${getSiteOrigin()}/docs/api): generated reference for every public export.`,
    `- [Benchmark](${getSiteOrigin()}/benchmark): memory at 288-shard scale against other JavaScript Discord libraries, with methodology and harness source.`,
    '',
  ].join('\n');
}

export async function getLLMsFull(): Promise<string> {
  const pages = await Promise.all(guidePagesInSidebarOrder().map(getPageMarkdown));

  return [`# Seyfert documentation`, '', `> ${SUMMARY}`, '', ...pages].join('\n');
}

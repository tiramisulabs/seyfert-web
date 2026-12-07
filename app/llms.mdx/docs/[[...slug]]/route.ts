import { notFound } from 'next/navigation';
import { getPageMarkdown } from '@/lib/llms';
import { guideSource } from '@/lib/source';

export const revalidate = false;

export async function GET(_request: Request, { params }: { params: Promise<{ slug?: string[] }> }) {
  const { slug } = await params;
  const page = guideSource.getPage(slug);
  if (!page) notFound();

  return new Response(await getPageMarkdown(page), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
}

export function generateStaticParams() {
  return guideSource.generateParams();
}

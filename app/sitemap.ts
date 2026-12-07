import type { MetadataRoute } from 'next';
import { getSiteOrigin } from '@/lib/deployment';
import { blogSource, guideSource } from '@/lib/source';

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = getSiteOrigin();

  const pages: MetadataRoute.Sitemap = ['/', '/benchmark', '/blog'].map((path) => ({
    url: `${origin}${path}`,
  }));

  const docs = guideSource.getPages().map((page) => ({
    url: `${origin}${page.url}`,
  }));

  const posts = blogSource.getPages().map((page) => ({
    url: `${origin}${page.url}`,
    lastModified: new Date(page.data.date),
  }));

  return [...pages, ...docs, ...posts];
}

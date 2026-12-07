import type { MetadataRoute } from 'next';
import { getSiteOrigin, isPreviewDeployment } from '@/lib/deployment';

export default function robots(): MetadataRoute.Robots {
  if (isPreviewDeployment) {
    return { rules: { userAgent: '*', disallow: '/' } };
  }

  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: `${getSiteOrigin()}/sitemap.xml`,
  };
}

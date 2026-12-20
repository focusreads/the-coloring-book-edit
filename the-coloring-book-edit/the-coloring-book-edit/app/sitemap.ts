import type { MetadataRoute } from 'next';
import { fetchSitemapEntries } from '@/lib/data';
import { fetchLicenseSettings } from '@/lib/license-settings.server';

// Dynamic sitemap from live database rows (Fix Bundle A, 2026-12-13):
// a dedicated light query (slug + timestamps only) replaces the old
// fetchPublicContent() reuse, whose bulk fetch timed out under
// free-tier pressure and left a 23-URL sitemap with no book pages.
// ISR refreshes it every 5 minutes, so newly published content
// appears without a redeploy. Submit https://the-coloring-book-edit.vercel.app/sitemap.xml
// in Google Search Console.
export const revalidate = 300;

const STATIC_PAGES: { path: string; priority: number }[] = [
  { path: '/', priority: 1 },
  { path: '/blog', priority: 0.8 },
  { path: '/capybara', priority: 0.9 },
  { path: '/play', priority: 0.9 },
  { path: '/play/color-twin', priority: 0.9 }, // Color Twin sheet game (added 2026-12-19)
  { path: '/reviews', priority: 0.9 },
  { path: '/collections', priority: 0.9 },
  { path: '/comparisons', priority: 0.8 },
  { path: '/about', priority: 0.4 },
  { path: '/contact', priority: 0.4 },
  { path: '/privacy', priority: 0.3 },
  { path: '/affiliate-disclosure', priority: 0.3 },
  { path: '/terms', priority: 0.3 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  const entries = await fetchSitemapEntries();
  // Static pages carry the newest content date on the site so their
  // lastModified stays honest instead of a frozen launch date.
  const newest = entries.reduce<Date>(
    (max, e) => (e.lastModified > max ? e.lastModified : max),
    new Date('2026-12-11'),
  );
  const byPath = new Map<string, MetadataRoute.Sitemap[number]>();
  const put = (path: string, lastModified: Date, priority: number) => {
    if (!byPath.has(path)) {
      byPath.set(path, { url: `${base}${path}`, lastModified, changeFrequency: 'weekly', priority });
    }
  };
  for (const p of STATIC_PAGES) put(p.path, newest, p.priority);
  // Commercial License page (2026-12-19): listed only while the
  // feature is enabled in Admin.
  const license = await fetchLicenseSettings();
  if (license.enabled) put('/license', newest, 0.7);
  for (const e of entries) put(e.path, e.lastModified, e.path.startsWith('/category/') ? 0.9 : 0.8);
  return [...byPath.values()];
}

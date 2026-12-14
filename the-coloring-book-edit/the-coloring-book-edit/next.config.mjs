/** @type {import('next').NextConfig} */
// Security headers (audit 2026-12-12). CSP keeps the directives that cannot
// break Next.js/AdSense/Supabase; script/style allow inline because Next.js
// and the design system use inline styles/scripts.
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
  { key: 'Content-Security-Policy', value: "default-src 'self'; script-src 'self' 'unsafe-inline' https://pagead2.googlesyndication.com https://www.googletagmanager.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://*.supabase.co wss://*.supabase.co https://pagead2.googlesyndication.com https://www.google-analytics.com; frame-src https://googleads.g.doubleclick.net https://tpc.googlesyndication.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
];
const nextConfig = {
  poweredByHeader: false,
  // Card/cover artwork is served through next/image (components/site.tsx
  // CardImage) so visitors get resized WebP variants instead of full-size
  // originals. All optimized srcs are local /api/img/... paths, so no
  // remotePatterns are needed. SVG is allowed (with Next's sandboxed
  // serving) so a stored SVG artwork can never 400 through the optimizer.
  images: {
    formats: ['image/webp'],
    // Cards/heroes never render wider than 1920; dropping the 2048/3840
    // device sizes stops the optimizer requesting oversized variants
    // from the artwork proxy (slow upstream 404s, 2026-12-13).
    // Improvement 07 F2 (2026-12-13): capped at 1200 — cover/card sources
    // are 560px and article heroes render ≤820px, so w=1920 variants only
    // wasted bandwidth. Retina heroes upscale slightly from 1200.
    deviceSizes: [640, 750, 828, 1080, 1200],
    // Page-weight fix 2026-12-14: the optimizer's default 60s cache
    // made it re-fetch full-size sources from the artwork proxy (and
    // the free-tier database behind it) on nearly every visit. Cache
    // optimized variants for an hour instead — repeat visits stay
    // fast and database-free, while a replaced cover still appears
    // within the hour.
    minimumCacheTTL: 3600,
    // Architecture rule 2026-12-14: product artwork lives in Supabase
    // Storage (object storage), the database holds only the URL.
    // Allow the optimizer to serve those public storage URLs.
    remotePatterns: [
      { protocol: 'https', hostname: 'ydqbdukxwgohotrbwqyo.supabase.co', pathname: '/storage/v1/object/public/**' },
    ],
    dangerouslyAllowSVG: true,
    contentDispositionType: 'attachment',
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
  },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  // Article backlinks sometimes use the plural /categories/... form or a
  // short category name; send those to the real category pages instead of
  // a 404 (found 2026-12-12: /categories/cozy).
  async redirects() {
    const short = [
      ['adult', 'adult-coloring-books'],
      ['floral', 'floral-coloring-books'],
      ['mandala', 'mandala-coloring-books'],
      ['kids', 'kids-coloring-books'],
      ['animal', 'animal-coloring-books'],
    ];
    // Removed empty categories (owner decision 2026-12-12): every old
    // Cozy/Botanical/Seasonal URL lands on Adult Coloring Books.
    const removedCats = [
      ['cozy', 'cozy-coloring-books'],
      ['botanical', 'botanical-coloring-books'],
      ['seasonal', 'seasonal-coloring-books'],
    ];
    return [
      ...removedCats.flatMap(([from, slug]) => [
        { source: `/category/${slug}`, destination: '/category/adult-coloring-books', permanent: false },
        { source: `/categories/${slug}`, destination: '/category/adult-coloring-books', permanent: false },
        { source: `/category/${from}`, destination: '/category/adult-coloring-books', permanent: false },
        { source: `/categories/${from}`, destination: '/category/adult-coloring-books', permanent: false },
      ]),
      ...short.map(([from, to]) => ({ source: `/categories/${from}`, destination: `/category/${to}`, permanent: true })),
      ...short.map(([from, to]) => ({ source: `/category/${from}`, destination: `/category/${to}`, permanent: true })),
      { source: '/categories/:slug', destination: '/category/:slug', permanent: true },
      // Short disclosure URL (Fix Bundle A, 2026-12-13): /disclosure
      // 404'd; the canonical page is /affiliate-disclosure.
      { source: '/disclosure', destination: '/affiliate-disclosure', permanent: true },
      // /books has no index page (books live under /books/<slug>); the
      // bare URL served a chromeless default 404 (QA 2026-12-14). Send
      // it to the collections index instead.
      { source: '/books', destination: '/collections', permanent: true },
      // Removed sections (owner decision 2026-12-12): T-Shirts moved to
      // the owner's external shop; Hoodies/Supplies capybara items live
      // in the Capybara Collection.
      { source: '/t-shirts', destination: 'https://wildwayprints.com/', permanent: false },
      { source: '/t-shirts/:path*', destination: 'https://wildwayprints.com/', permanent: false },
      { source: '/hoodies', destination: '/capybara', permanent: false },
      { source: '/hoodies/:path*', destination: '/capybara', permanent: false },
      { source: '/coloring-supplies', destination: '/capybara', permanent: false },
      { source: '/coloring-supplies/:path*', destination: '/capybara', permanent: false },
    ];
  },
};
export default nextConfig;

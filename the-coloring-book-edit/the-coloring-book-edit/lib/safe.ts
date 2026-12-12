/** Security helpers (audit 2026-12-12). */
export function serializeJsonLd(value: unknown): string {
  // Escape characters that could break out of the <script> tag (stored XSS
  // via a book/article title containing </script>).
  return JSON.stringify(value)
    .replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}
/** Only http(s) external links may render; javascript:/data: etc. become '#'. */
export function safeExternalUrl(url?: string | null): string {
  if (!url) return '#';
  try {
    const u = new URL(url.trim());
    return (u.protocol === 'https:' || u.protocol === 'http:') ? u.toString() : '#';
  } catch { return '#'; }
}

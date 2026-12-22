/**
 * Route A media URL rewriting (2026-12-21 preview).
 *
 * Supabase Storage public URLs and own-site /api/img proxy references
 * render as repo-static paths (/media/..., /printables/...) when the
 * file is staged in public/. Database values are never touched; the
 * rewrite happens only in the public data/render layer, so Admin
 * keeps seeing (and saving) the original Storage/proxy values.
 *
 * Pure functions taking the generated media index
 * (lib/snapshot/media-index.json) so `node --test` exercises the
 * exact production logic. Unstaged files keep their original URL —
 * the rewrite never invents a local path that would 404.
 */

const STORAGE_RE = /\/storage\/v1\/object\/public\/site-media\/([^\s"'<>)\\]+)/;
const MEDIA_REF_RE = /\/api\/img\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;
const PROXY_RE = /\/api\/img\/(article|book|review)\/([a-z0-9][a-z0-9-]{0,200})/i;
const SETTING_RE = /\/api\/img\/setting\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]{1,80})/;
const PRINTABLE_ABS_RE = /^https?:\/\/[^/]+(\/printables\/[A-Za-z0-9._-]+\.pdf)$/i;

/**
 * @param {string} url
 * @param {{ files?: string[], printables?: string[], mediaById?: Record<string,string>,
 *   articleImage?: Record<string,string>, bookImage?: Record<string,string>,
 *   reviewImage?: Record<string,string>, settingImage?: Record<string,string> }} index
 * @returns {string} rewritten URL, or the original when nothing staged matches
 */
export function rewriteMediaUrl(url, index) {
  if (!url || typeof url !== 'string' || !index) return url;
  const files = new Set(index.files || []);
  const printables = new Set(index.printables || []);

  const storage = url.match(STORAGE_RE);
  if (storage) {
    let path = storage[1];
    try { path = decodeURIComponent(path); } catch { /* keep raw */ }
    if (path.startsWith('printables/')) {
      const file = path.slice('printables/'.length);
      if (printables.has(file)) return `/printables/${file}`;
    }
    if (files.has(path)) return `/media/${path}`;
    return url;
  }

  const media = url.match(MEDIA_REF_RE);
  if (media) {
    const path = index.mediaById?.[media[1].toLowerCase()];
    if (path && files.has(path)) return `/media/${path}`;
    return url;
  }

  const setting = url.match(SETTING_RE);
  if (setting) {
    const path = index.settingImage?.[`${setting[1]}/${setting[2]}`];
    if (path && files.has(path)) return `/media/${path}`;
    return url;
  }

  const proxy = url.match(PROXY_RE);
  if (proxy) {
    const map = proxy[1] === 'article' ? index.articleImage
      : proxy[1] === 'book' ? index.bookImage : index.reviewImage;
    const path = map?.[proxy[2].toLowerCase()];
    if (path && files.has(path)) return `/media/${path}`;
    return url;
  }

  const printable = url.match(PRINTABLE_ABS_RE);
  if (printable) {
    const file = printable[1].slice('/printables/'.length);
    if (printables.has(file)) return printable[1];
    return url;
  }

  return url;
}

const URL_CANDIDATE_RE = /(?:https?:\/\/[^\s"'<>)\\]+|\/api\/img\/[^\s"'<>)\\]+|\/printables\/[^\s"'<>)\\]+)/g;

/**
 * Rewrite every staged media reference inside article body text
 * (markdown images/links and plain URLs). External links that are
 * not our media (Amazon, sister sites) pass through unchanged.
 */
export function rewriteMediaText(text, index) {
  if (!text || typeof text !== 'string' || !index) return text;
  return text.replace(URL_CANDIDATE_RE, (candidate) => rewriteMediaUrl(candidate, index));
}

/**
 * Resolve an /api/img/... request path to a staged static path, or
 * null. Used by the image route as a database-free first answer.
 * @param {string[]} parts path segments after /api/img/
 */
export function resolveProxyPath(parts, index) {
  if (!Array.isArray(parts) || !index) return null;
  const files = new Set(index.files || []);
  const toMedia = (path) => (path && files.has(path) ? `/media/${path}` : null);
  if (parts[0] === 'media' && parts[1]) return toMedia(index.mediaById?.[String(parts[1]).toLowerCase()]);
  if (parts[0] === 'article' && parts[1]) return toMedia(index.articleImage?.[String(parts[1]).toLowerCase()]);
  if (parts[0] === 'book' && parts[1]) return toMedia(index.bookImage?.[String(parts[1]).toLowerCase()]);
  if (parts[0] === 'review' && parts[1]) return toMedia(index.reviewImage?.[String(parts[1]).toLowerCase()]);
  if (parts[0] === 'setting' && parts[1] && parts[2]) return toMedia(index.settingImage?.[`${parts[1]}/${parts[2]}`]);
  return null;
}

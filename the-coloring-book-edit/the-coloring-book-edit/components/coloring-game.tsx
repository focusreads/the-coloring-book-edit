'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AGE_BANDS, BLANK_FILL, FILL_PATTERNS, GAME_COLORS, NUMBER_COLORS, STARTER_SVG_BY_SLUG,
  emptyProgress, emptyReveal, nextUnlock, numberMapFor, pageUnlocked, sanitizeSvg, starsForFinish,
  stickerCount, totalStars, unlockedPalettes,
  type AgeBand, type FillPattern, type GalleryItem, type GameCategory, type GamePage,
  type GameParentLink, type GameSettings, type ProgressState,
} from '@/lib/coloring-game/game';
import {
  bandPages, completeReveal, completedSlugs, hiddenCountFor,
  isRevealed, migrateReveal, parseRevealState, revealedPagesFor,
} from '@/lib/coloring-game/reveal';
import { TrackedAmazonLink } from '@/components/site';
import { LicenseCta } from '@/components/license-code';
import { authorizeDownload, drawWatermarkStrip } from '@/lib/license/watermark';
import { DISCLOSURE } from '@/lib/seed';

/**
 * Play & Color — kids coloring game (Admin panel build 2026-12-18).
 * Content comes from Admin → Coloring Game (Supabase tables +
 * Storage SVG files), with the bundled starter set as the
 * last-known-good fallback. Progression (stars, stickers, My
 * Gallery) lives only on the child's device: no accounts, no
 * personal data, no ads in the play area. Commerce sits behind the
 * parent gate. Coloring cannot fail: no timers, no lives, no
 * "wrong" feedback — color-by-number matches earn a bonus star but
 * any color always fills.
 */

export interface GameProps {
  pages: GamePage[];
  categories: GameCategory[];
  parentLinks: GameParentLink[];
  settings: GameSettings;
  /** slug -> title for parent-shelf book links. */
  bookTitles: Record<string, string>;
  /** Commercial License feature on/off (parent-shelf offer). */
  licenseEnabled?: boolean;
}

type Mode = 'fill' | 'paint' | 'numbers';

const PROGRESS_KEY = 'tcbe-game-progress-v1';

function loadProgress(): ProgressState {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return emptyProgress();
    const p = JSON.parse(raw);
    return {
      stars: p.stars && typeof p.stars === 'object' ? p.stars : {},
      stickers: p.stickers && typeof p.stickers === 'object' ? p.stickers : {},
      gallery: Array.isArray(p.gallery) ? p.gallery.slice(0, 60) : [],
      reveal: parseRevealState(p.reveal) ?? emptyReveal(),
    };
  } catch { return emptyProgress(); }
}
function saveProgress(p: ProgressState) {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch { /* full storage: gallery thumbs are small; ignore */ }
}

/* SVG artwork loading: bundled starter markup is instant; Storage
 * files fetch lazily and cache for the session. A failed fetch falls
 * back to the bundled starter artwork for the same slug, so a
 * Storage hiccup never shows a broken picture. */
const svgCache = new Map<string, string>();
function usePageSvg(page: GamePage | null): string {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    if (!page) { setSvg(''); return; }
    const inline = page.svgInline || STARTER_SVG_BY_SLUG[page.slug] || '';
    if (inline) { setSvg(sanitizeSvg(inline)); return; }
    const cached = svgCache.get(page.slug);
    if (cached) { setSvg(cached); return; }
    let alive = true;
    setSvg('');
    fetch(page.svgUrl)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((text) => {
        const clean = sanitizeSvg(text);
        if (clean) svgCache.set(page.slug, clean);
        if (alive) setSvg(clean || sanitizeSvg(STARTER_SVG_BY_SLUG[page.slug] || ''));
      })
      .catch(() => { if (alive) setSvg(sanitizeSvg(STARTER_SVG_BY_SLUG[page.slug] || '')); });
    return () => { alive = false; };
  }, [page]);
  return svg;
}

function usePop(soundOn: boolean) {
  const ctxRef = useRef<AudioContext | null>(null);
  return useCallback((freq = 560) => {
    if (!soundOn) return;
    try {
      ctxRef.current = ctxRef.current || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const ctx = ctxRef.current;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = freq + Math.random() * 200;
      g.gain.setValueAtTime(0.12, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.14);
      o.connect(g); g.connect(ctx.destination);
      o.start(); o.stop(ctx.currentTime + 0.15);
    } catch { /* sound is optional */ }
  }, [soundOn]);
}

/* Pattern fills are stored as `pattern:<id>:<hex>` tokens; rendering
 * turns each into an SVG pattern def tinted with that color. */
const isPatternFill = (v: string) => v.startsWith('pattern:');
function patternDefsFor(fills: Record<number, string>): string {
  const defs = new Map<string, string>();
  for (const v of Object.values(fills)) {
    if (!isPatternFill(v)) continue;
    const [, pid, hex] = v.split(':');
    const id = `cg-pat-${pid}-${hex.replace('#', '')}`;
    if (defs.has(id)) continue;
    if (pid === 'dots') defs.set(id, `<pattern id="${id}" width="26" height="26" patternUnits="userSpaceOnUse"><rect width="26" height="26" fill="${hex}"/><circle cx="7" cy="7" r="4" fill="#ffffff" opacity="0.55"/><circle cx="20" cy="20" r="4" fill="#ffffff" opacity="0.55"/></pattern>`);
    if (pid === 'stripes') defs.set(id, `<pattern id="${id}" width="24" height="24" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><rect width="24" height="24" fill="${hex}"/><rect width="9" height="24" fill="#ffffff" opacity="0.45"/></pattern>`);
    if (pid === 'stars') defs.set(id, `<pattern id="${id}" width="34" height="34" patternUnits="userSpaceOnUse"><rect width="34" height="34" fill="${hex}"/><path d="M17 6l3.2 7.2 7.8.8-5.8 5.3 1.6 7.7L17 23.2 10.2 27l1.6-7.7-5.8-5.3 7.8-.8z" fill="#ffffff" opacity="0.6"/></pattern>`);
  }
  return [...defs.values()].join('');
}
const renderFill = (v: string): string => {
  if (!isPatternFill(v)) return v;
  const [, pid, hex] = v.split(':');
  return `url(#cg-pat-${pid}-${hex.replace('#', '')})`;
};

export default function ColoringGame({ pages, categories, parentLinks, settings, bookTitles, licenseEnabled = false }: GameProps) {
  const [category, setCategory] = useState<string>('All');
  const [ageFilter, setAgeFilter] = useState<'all' | AgeBand>('all');
  const [view, setView] = useState<'grid' | 'gallery'>('grid');
  const [page, setPage] = useState<GamePage | null>(null);
  const [color, setColor] = useState(GAME_COLORS[0].hex);
  const [pattern, setPattern] = useState<FillPattern>('solid');
  const [rainbow, setRainbow] = useState(false);
  const [mode, setMode] = useState<Mode>('fill');
  const [numberColor, setNumberColor] = useState(1);
  const [fills, setFills] = useState<Record<number, string>>({});
  const [history, setHistory] = useState<Record<number, string>[]>([]);
  const [usedSurprise, setUsedSurprise] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [cheer, setCheer] = useState<{ stars: number; newSticker: boolean; unlockedTitle?: string } | null>(null);
  const [ageBand, setAgeBand] = useState<AgeBand>('6-8');
  const [progressReady, setProgressReady] = useState(false);
  const [justUnlocked, setJustUnlocked] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadDone, setDownloadDone] = useState<string | null>(null);
  const [progress, setProgress] = useState<ProgressState>(emptyProgress);
  const [gateOpen, setGateOpen] = useState(false);
  const [gate, setGate] = useState<{ a: number; b: number } | null>(null);
  const [gateAnswer, setGateAnswer] = useState('');
  const [gateMsg, setGateMsg] = useState('');
  const [parentsOpen, setParentsOpen] = useState(false);
  // Commercial License offer in the parent shelf: seeded from the
  // server prop, refreshed once from the public settings endpoint
  // so an Admin toggle shows without waiting for ISR regeneration.
  const [licenseOn, setLicenseOn] = useState(licenseEnabled);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/license/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (!cancelled && data) setLicenseOn(Boolean(data.enabled)); })
      .catch(() => { /* keep the server-seeded value */ });
    return () => { cancelled = true; };
  }, []);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const paintingRef = useRef(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishedRef = useRef(false);
  const rainbowStep = useRef(0);
  const pop = usePop(soundOn);
  const pageSvg = usePageSvg(page);

  useEffect(() => {
    const loaded = loadProgress();
    // Legacy visitors (progress saved before progressive reveal):
    // everything they already finished stays revealed.
    const migrated = loaded.reveal.counted.length || !Object.keys(loaded.stickers).length
      ? loaded
      : { ...loaded, reveal: migrateReveal(loaded) };
    setProgress(migrated);
    setAgeBand(migrated.reveal.lastBand);
    setProgressReady(true);
  }, []);
  useEffect(() => () => { if (resetTimerRef.current) clearTimeout(resetTimerRef.current); }, []);

  const stickers = stickerCount(progress);
  const stars = totalStars(progress);
  const palettes = unlockedPalettes(stickers);
  const upcoming = nextUnlock(stickers);
  const rainbowUnlocked = palettes.some((p) => p.label === 'Rainbow Surprise');
  const paletteColors = useMemo(
    () => [...GAME_COLORS, ...palettes.flatMap((p) => p.colors)],
    [palettes],
  );

  /* Progressive reveal (2026-12-19): age-first picker; finishing a
   * picture reveals the next surprise. Reveal applies only after
   * the child's saved progress loads, so the server-rendered page
   * (and search engines) still see the full library exactly as
   * before — reveal is a client-side visual state. */
  const revealOn = settings.revealEnabled && progressReady;
  const completed = useMemo(() => completedSlugs(progress), [progress]);
  const bandList = useMemo(() => bandPages(pages, ageBand), [pages, ageBand]);
  const revealedList = useMemo(
    () => (revealOn ? revealedPagesFor(pages, ageBand, progress.reveal, settings, completed) : bandList),
    [revealOn, pages, ageBand, progress.reveal, settings, completed, bandList],
  );
  const hiddenCount = revealOn ? hiddenCountFor(pages, ageBand, progress.reveal, settings, completed) : 0;
  const bandCategories = useMemo(
    () => categories.filter((c) => revealedList.some((p) => p.categorySlug === c.slug)),
    [categories, revealedList],
  );
  const effectiveCategory = category !== 'All' && bandCategories.some((c) => c.slug === category) ? category : 'All';
  const visiblePages = useMemo(() => (revealOn
    ? revealedList.filter((p) => effectiveCategory === 'All' || p.categorySlug === effectiveCategory)
    : pages.filter((p) => (category === 'All' || p.categorySlug === category)
      && (ageFilter === 'all' || p.ageBand === ageFilter))),
  [revealOn, revealedList, effectiveCategory, pages, category, ageFilter]);

  const chooseBand = (band: AgeBand) => {
    setAgeBand(band);
    setCategory('All');
    setProgress((prev) => {
      const next = { ...prev, reveal: { ...prev.reveal, lastBand: band } };
      saveProgress(next);
      return next;
    });
    pop(600);
  };

  const total = page ? page.regionCount : 0;
  const colored = useMemo(
    () => Object.values(fills).filter((c) => c.toLowerCase() !== BLANK_FILL).length,
    [fills],
  );
  const numbers = useMemo(
    () => (page && page.colorByNumber ? numberMapFor(page.slug, page.regionCount) : []),
    [page],
  );
  const numbersMatched = useMemo(() => {
    if (!numbers.length) return 0;
    return numbers.reduce((acc, n, i) => {
      const f = fills[i];
      if (!f) return acc;
      const hex = isPatternFill(f) ? f.split(':')[2] : f;
      return acc + (NUMBER_COLORS.find((c) => c.n === n)?.hex === hex ? 1 : 0);
    }, 0);
  }, [fills, numbers]);

  /* Apply fills + pattern defs + number overlays to the live SVG. */
  const applyArtwork = useCallback(() => {
    const svg = svgRef.current;
    if (!svg || !page) return;
    let defs = svg.querySelector('defs[data-cg]');
    if (!defs) {
      defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      defs.setAttribute('data-cg', '1');
      svg.insertBefore(defs, svg.firstChild);
    }
    defs.innerHTML = patternDefsFor(fills);
    const regions = svg.querySelectorAll('.region');
    regions.forEach((el, i) => {
      el.setAttribute('fill', renderFill(fills[i] || BLANK_FILL));
    });
    svg.querySelectorAll('g[data-cg-numbers]').forEach((g) => g.remove());
    if (mode === 'numbers' && numbers.length) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('data-cg-numbers', '1');
      g.setAttribute('pointer-events', 'none');
      regions.forEach((el, i) => {
        try {
          const bb = (el as SVGGraphicsElement).getBBox();
          if (bb.width < 26 || bb.height < 20) return;
          const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
          t.setAttribute('x', String(bb.x + bb.width / 2));
          t.setAttribute('y', String(bb.y + bb.height / 2 + 7));
          t.setAttribute('text-anchor', 'middle');
          t.setAttribute('font-size', '20');
          t.setAttribute('font-weight', '700');
          t.setAttribute('fill', '#263D32');
          t.setAttribute('opacity', '0.75');
          t.textContent = String(numbers[i]);
          g.appendChild(t);
        } catch { /* region without bbox: skip its number */ }
      });
      svg.appendChild(g);
    }
  }, [fills, page, mode, numbers]);

  /* Re-apply after EVERY render (layout effect, before paint):
   * React can re-set the SVG's innerHTML on unrelated re-renders
   * (e.g. the finish celebration), which wipes the fill attributes
   * this code sets directly on the DOM. Re-applying unconditionally
   * keeps the artwork painted; it is cheap and idempotent.
   * (Bug found by browser test 2026-12-18: finished picture
   * appeared blank under the celebration overlay.) */
  useLayoutEffect(() => { applyArtwork(); });

  const pushHistory = useCallback((snapshot: Record<number, string>) => {
    setHistory((h) => [...h.slice(-49), snapshot]);
  }, []);

  const currentFillValue = useCallback((): string => {
    if (mode === 'numbers') return NUMBER_COLORS.find((c) => c.n === numberColor)?.hex || color;
    if (rainbow && rainbowUnlocked) {
      rainbowStep.current += 1;
      return `hsl(${(rainbowStep.current * 47) % 360},85%,60%)`;
    }
    return pattern === 'solid' ? color : `pattern:${pattern}:${color}`;
  }, [mode, numberColor, color, pattern, rainbow, rainbowUnlocked]);

  const fillRegion = useCallback((idx: number) => {
    // Coloring again cancels a pending reset confirmation.
    if (resetTimerRef.current) { clearTimeout(resetTimerRef.current); resetTimerRef.current = null; }
    setConfirmReset(false);
    const value = currentFillValue();
    setFills((prev) => {
      if ((prev[idx] || BLANK_FILL) === value) return prev;
      pushHistory(prev);
      return { ...prev, [idx]: value };
    });
    pop();
  }, [currentFillValue, pop, pushHistory]);

  const regionIndexFromEvent = (e: React.PointerEvent): number | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const target = (e.target as Element).closest?.('.region');
    if (!target) return null;
    const regions = Array.from(svg.querySelectorAll('.region'));
    const idx = regions.indexOf(target as Element);
    return idx >= 0 ? idx : null;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const idx = regionIndexFromEvent(e);
    if (idx === null) return;
    e.preventDefault();
    fillRegion(idx);
    if (mode === 'paint') paintingRef.current = true;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (mode !== 'paint' || !paintingRef.current) return;
    const svg = svgRef.current;
    if (!svg) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const target = el?.closest?.('.region');
    if (!target || !svg.contains(target)) return;
    const idx = Array.from(svg.querySelectorAll('.region')).indexOf(target as Element);
    if (idx >= 0) fillRegion(idx);
  };
  const stopPainting = () => { paintingRef.current = false; };

  const openPage = (p: GamePage, restore?: Record<number, string>) => {
    if (!pageUnlocked(p, stickers)) return;
    if (revealOn && !isRevealed(pages, p, progress.reveal, settings, completed)) return;
    if (justUnlocked === p.slug) setJustUnlocked(null);
    if (revealOn) setAgeBand(p.ageBand);
    setPage(p);
    setFills(restore ? { ...restore } : {});
    setHistory([]);
    setUsedSurprise(false);
    setCheer(null);
    setDownloadDone(null);
    if (resetTimerRef.current) { clearTimeout(resetTimerRef.current); resetTimerRef.current = null; }
    setConfirmReset(false);
    // Reopening an already-finished picture (Color again) must not
    // re-celebrate; clearing it re-arms the finish celebration.
    finishedRef.current = !!restore && Object.keys(restore).length >= p.regionCount;
    setMode('fill');
    pop(660);
  };

  const undo = () => {
    setHistory((h) => {
      if (!h.length) return h;
      setFills(h[h.length - 1]);
      return h.slice(0, -1);
    });
    pop(440);
  };
  /* Reset colors: clears every fill on the current picture back to
   * the blank outline AND removes this picture's saved My Gallery
   * entry, so reopening it starts blank. Stars and stickers already
   * earned are kept (they are achievements, not progress), and other
   * pictures are untouched. Two-tap protection: the first tap arms
   * the button ("Tap again to clear all") for a few seconds; only
   * the second tap clears. The reset is undoable — Undo restores the
   * colors, and finishing the picture again re-saves it to My
   * Gallery through the normal finish flow. */
  const resetColors = () => {
    if (!page) return;
    if (!confirmReset) {
      setConfirmReset(true);
      if (resetTimerRef.current) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => { setConfirmReset(false); resetTimerRef.current = null; }, 3500);
      pop(500);
      return;
    }
    if (resetTimerRef.current) { clearTimeout(resetTimerRef.current); resetTimerRef.current = null; }
    setConfirmReset(false);
    pushHistory(fills);
    setFills({});
    finishedRef.current = false;
    setCheer(null);
    setProgress((prev) => {
      if (!prev.gallery.some((g) => g.slug === page.slug)) return prev;
      const next = { ...prev, gallery: prev.gallery.filter((g) => g.slug !== page.slug) };
      saveProgress(next);
      return next;
    });
    pop(380);
  };
  const surprise = () => {
    if (!page) return;
    pushHistory(fills);
    setUsedSurprise(true);
    const pool = paletteColors.map((c) => c.hex).filter((c) => c !== BLANK_FILL && c !== '#000000');
    const next: Record<number, string> = { ...fills };
    for (let i = 0; i < page.regionCount; i++) {
      if ((next[i] || BLANK_FILL) === BLANK_FILL) next[i] = pool[Math.floor(Math.random() * pool.length)];
    }
    setFills(next);
    pop(720);
  };

  /* Render the live SVG (fills + pattern defs already applied to the
   * DOM by applyArtwork) onto a white canvas. The color-by-number
   * guide numbers are stripped so the saved picture is clean art.
   * Everything happens on the child's device: no upload, no server. */
  const renderCanvas = useCallback((w: number, h: number): Promise<HTMLCanvasElement | null> => new Promise((resolve) => {
    const svg = svgRef.current;
    if (!svg) { resolve(null); return; }
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.querySelectorAll('g[data-cg-numbers]').forEach((g) => g.remove());
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));
    const xml = new XMLSerializer().serializeToString(clone);
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) { resolve(null); return; }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas);
    };
    img.onerror = () => resolve(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  }), []);

  const renderPng = useCallback(async (w: number, h: number): Promise<string> => {
    const canvas = await renderCanvas(w, h);
    return canvas ? canvas.toDataURL('image/png') : '';
  }, [renderCanvas]);

  /* Download: save the current picture (finished or in progress, in
   * any mode) as a 1600×1200 PNG the family can keep or print.
   * Standard route: canvas → Blob → object URL → <a download>.
   * iOS Safari ignores the download attribute and popup-blockers
   * reject window.open after an await, so on iOS we open a blank
   * tab synchronously inside the tap, then point it at the image —
   * parents can long-press → Save Image. The same new-tab route is
   * the fallback wherever <a download> is unsupported. */
  const downloadPng = async () => {
    if (!page || downloading) return;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const canDownload = 'download' in document.createElement('a');
    const iosTab = (isIOS || !canDownload) ? window.open('', '_blank') : null;
    setDownloading(true);
    try {
      const canvas = await renderCanvas(1600, 1200);
      /* Free downloads carry the personal-use strip while the
       * commercial license is on; licensed devices (stored code)
       * download clean. Same canvas feeds the standard and iOS
       * paths below, so both get the strip. */
      if (canvas) {
        const auth = await authorizeDownload('picture');
        if (auth.watermark) {
          const ctx = canvas.getContext('2d');
          if (ctx) drawWatermarkStrip(ctx, canvas.width, canvas.height);
        }
      }
      const blob = canvas ? await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png')) : null;
      if (!blob) { iosTab?.close(); return; }
      const url = URL.createObjectURL(blob);
      if (iosTab) {
        iosTab.location.href = url;
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = `${page.slug}-colored.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      pop(760);
      /* Post-download confirmation (same pattern as Color Twin):
       * show the "Picture downloaded" card with a × close button;
       * a download from the finish overlay closes the celebration. */
      setDownloadDone(`${page.slug}-colored.png`);
      setCheer(null);
    } finally {
      setDownloading(false);
    }
  };

  /* Finish: stars + sticker + gallery save (once per completion). */
  useEffect(() => {
    if (colored < total) finishedRef.current = false;
    if (!page || total === 0 || colored !== total || finishedRef.current) return;
    finishedRef.current = true;
    const earned = starsForFinish({
      usedSurprise,
      numbersMatched: mode === 'numbers' || numbers.length ? numbersMatched : 0,
      numbersTotal: numbers.length,
      ageBand: page.ageBand,
    });
    const newSticker = !progress.stickers[page.slug];
    const completion = completeReveal(pages, progress.reveal, settings, page.slug, completedSlugs(progress));
    setProgress((prev) => {
      const next: ProgressState = {
        ...prev,
        stars: { ...prev.stars, [page.slug]: Math.max(prev.stars[page.slug] || 0, earned) },
        stickers: { ...prev.stickers, [page.slug]: true },
        reveal: completion.reveal,
      };
      saveProgress(next);
      return next;
    });
    if (completion.unlocked) setJustUnlocked(completion.unlocked.slug);
    renderPng(480, 360).then((thumb) => {
      setProgress((prev) => {
        const item: GalleryItem = {
          slug: page.slug, title: page.title,
          finishedAt: new Date().toISOString(), stars: earned,
          thumb, fills: { ...fills },
        };
        const next = { ...prev, gallery: [item, ...prev.gallery.filter((g) => g.slug !== page.slug)].slice(0, 60) };
        saveProgress(next);
        return next;
      });
    });
    setCheer({ stars: earned, newSticker, unlockedTitle: completion.unlocked?.title });
    pop(880);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colored, total, page]);

  const openGate = () => {
    setGate({ a: 6 + Math.floor(Math.random() * 7), b: 3 + Math.floor(Math.random() * 7) });
    setGateAnswer('');
    setGateMsg('');
    setGateOpen(true);
  };
  const submitGate = () => {
    if (!gate) return;
    if (parseInt(gateAnswer, 10) === gate.a + gate.b) {
      setParentsOpen(true);
      setGateOpen(false);
      setGateMsg('');
    } else {
      setGateMsg('Not quite — grown-ups, please try again.');
    }
  };

  const parentsArea = (
    <ParentsArea gateOpen={gateOpen} gate={gate} gateAnswer={gateAnswer} gateMsg={gateMsg}
      parentsOpen={parentsOpen} parentLinks={parentLinks} bookTitles={bookTitles} settings={settings}
      licenseEnabled={licenseOn}
      onOpenGate={openGate} onAnswer={setGateAnswer} onSubmit={submitGate} />
  );

  if (!page) {
    return (
      <div className="cg-root">
        <div className="cg-progress-strip" aria-label="Your coloring progress">
          <span className="cg-chip">★ {stars} stars</span>
          <span className="cg-chip">🏅 {stickers} stickers</span>
          <span className="cg-chip">🖼 {progress.gallery.length} in My Gallery</span>
          {upcoming && <span className="cg-chip cg-chip-next">{upcoming.stickers - stickers} more sticker{upcoming.stickers - stickers === 1 ? '' : 's'} to unlock {upcoming.label}</span>}
        </div>
        <div className="cg-tabs" role="tablist" aria-label="Game views">
          <button type="button" role="tab" aria-selected={view === 'grid'}
            className={'cg-tab' + (view === 'grid' ? ' active' : '')} onClick={() => setView('grid')}>Pictures</button>
          <button type="button" role="tab" aria-selected={view === 'gallery'}
            className={'cg-tab' + (view === 'gallery' ? ' active' : '')} onClick={() => setView('gallery')}>My Gallery</button>
        </div>
        {view === 'gallery' ? (
          progress.gallery.length ? (
            <div className="cg-grid">
              {progress.gallery.map((g) => {
                const p = pages.find((x) => x.slug === g.slug);
                return (
                  <div key={g.slug} className="cg-card cg-gallery-card">
                    {g.thumb
                      ? <img src={g.thumb} alt={`${g.title} — your finished picture`} className="cg-thumb-img" />
                      : <span className="cg-thumb-missing">🖼</span>}
                    <span className="cg-card-title">{g.title}</span>
                    <span className="cg-card-meta">{'★'.repeat(g.stars)}{'☆'.repeat(3 - g.stars)} · finished {new Date(g.finishedAt).toLocaleDateString('en-US')}</span>
                    <span className="cg-gallery-actions">
                      {p && <button type="button" className="cg-tool" onClick={() => openPage(p, g.fills)}>Color again</button>}
                      <button type="button" className="cg-tool" onClick={() => {
                        setProgress((prev) => {
                          const next = { ...prev, gallery: prev.gallery.filter((x) => x.slug !== g.slug) };
                          saveProgress(next);
                          return next;
                        });
                      }}>Remove</button>
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="cg-empty">No finished pictures yet. Color a picture all the way and it will appear here with your stars and sticker.</p>
          )
        ) : (
          <>
            <div className="cg-tabs" role="tablist" aria-label="Picture categories">
              <button type="button" role="tab" aria-selected={(revealOn ? effectiveCategory : category) === 'All'}
                className={'cg-tab' + ((revealOn ? effectiveCategory : category) === 'All' ? ' active' : '')} onClick={() => setCategory('All')}>All</button>
              {(revealOn ? bandCategories : categories).map((c) => (
                <button key={c.slug} type="button" role="tab" aria-selected={(revealOn ? effectiveCategory : category) === c.slug}
                  className={'cg-tab' + ((revealOn ? effectiveCategory : category) === c.slug ? ' active' : '')} onClick={() => setCategory(c.slug)}>
                  {c.name}
                </button>
              ))}
            </div>
            {revealOn ? (
              <div className="cg-age-picker" role="tablist" aria-label="Choose your age">
                {AGE_BANDS.map((a) => {
                  const bandTotal = bandPages(pages, a.id).length;
                  const bandRevealed = revealedPagesFor(pages, a.id, progress.reveal, settings, completed).length;
                  return (
                    <button key={a.id} type="button" role="tab" aria-selected={ageBand === a.id}
                      data-testid={`cg-age-${a.id}`}
                      className={'cg-age-btn' + (ageBand === a.id ? ' active' : '')}
                      onClick={() => chooseBand(a.id)}>
                      {a.label}
                      <span className="cg-age-btn-sub">{bandRevealed} open{bandTotal - bandRevealed > 0 ? ` · ${bandTotal - bandRevealed} surprises` : ''}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="cg-tabs" role="tablist" aria-label="Age groups">
                <button type="button" role="tab" aria-selected={ageFilter === 'all'}
                  className={'cg-tab cg-tab-age' + (ageFilter === 'all' ? ' active' : '')} onClick={() => setAgeFilter('all')}>All ages</button>
                {AGE_BANDS.map((a) => (
                  <button key={a.id} type="button" role="tab" aria-selected={ageFilter === a.id}
                    className={'cg-tab cg-tab-age' + (ageFilter === a.id ? ' active' : '')} onClick={() => setAgeFilter(a.id)}>
                    {a.label}
                  </button>
                ))}
              </div>
            )}
            {visiblePages.length ? (
              <div className="cg-grid">
                {visiblePages.map((p) => {
                  const locked = !pageUnlocked(p, stickers);
                  const earned = progress.stars[p.slug] || 0;
                  return (
                    <button key={p.slug} type="button" className={'cg-card' + (locked ? ' cg-locked' : '') + (justUnlocked === p.slug ? ' cg-card-new' : '')}
                      onClick={() => openPage(p)} disabled={locked}
                      aria-label={locked ? `${p.title} — earn ${p.unlockStickers} stickers to unlock` : `Color ${p.title}`}>
                      <PageThumb page={p} />
                      <span className="cg-card-title">{p.title}</span>
                      <span className="cg-card-meta">
                        Ages {p.ageBand} · {p.regionCount} parts
                        {p.colorByNumber ? ' · Numbers' : ''}
                        {earned ? ` · ${'★'.repeat(earned)}` : ''}
                      </span>
                      {locked && <span className="cg-lock-badge">🔒 Earn {p.unlockStickers} stickers to unlock</span>}
                      {justUnlocked === p.slug && <span className="cg-new-badge">🎉 New picture!</span>}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="cg-empty">No pictures in this group yet — new pictures are added every week.</p>
            )}
            {revealOn && hiddenCount > 0 && (
              <p className="cg-teaser" data-testid="cg-reveal-teaser" role="status">
                🎁 {hiddenCount} more surprise{hiddenCount === 1 ? '' : 's'} waiting — finish a picture to reveal the next one!
              </p>
            )}
          </>
        )}
        {parentsArea}
      </div>
    );
  }

  return (
    <div className="cg-root">
      <div className="cg-stage-wrap">
        <div className="cg-stage">
          {pageSvg ? (
            <svg ref={svgRef} viewBox="0 0 800 600" className="cg-art" role="img"
              aria-label={`${page.title} coloring page`}
              onPointerDown={onPointerDown} onPointerMove={onPointerMove}
              onPointerUp={stopPainting} onPointerLeave={stopPainting}
              dangerouslySetInnerHTML={{ __html: pageSvg }} />
          ) : (
            <div className="cg-loading" role="status">Loading your picture…</div>
          )}
          {cheer && (
            <div className="cg-cheer" role="dialog" aria-label="Picture finished">
              <button type="button" className="cg-close" data-testid="cg-cheer-close" aria-label="Close" onClick={() => setCheer(null)}>
                <span aria-hidden="true">×</span>
              </button>
              <span className="cg-stars" aria-hidden="true">{'★'.repeat(cheer.stars)}{'☆'.repeat(3 - cheer.stars)}</span>
              Great job! You colored everything!
              <span className="cg-cheer-sub">
                {cheer.newSticker ? 'You earned a new sticker! ' : ''}Your picture is saved in My Gallery. Download it to keep or print a copy.
              </span>
              {cheer.unlockedTitle && <span className="cg-unlock-line" data-testid="cg-unlock-line">🎉 New picture unlocked!</span>}
              <span className="cg-cheer-actions">
                <button type="button" className="cg-tool cg-tool-download" onClick={downloadPng} disabled={downloading}>
                  {downloading ? 'Preparing…' : '⬇ Download picture'}
                </button>
                {cheer.unlockedTitle && (
                  <button type="button" className="cg-tool" data-testid="cg-see-unlocked" onClick={() => { setCheer(null); setPage(null); }}>See my new picture</button>
                )}
                <button type="button" className="cg-tool" onClick={() => setCheer(null)}>Keep coloring</button>
              </span>
            </div>
          )}
        </div>
        {downloadDone && (
          <div className="cg-download-done" role="status" aria-live="polite" data-testid="cg-download-done">
            <button type="button" className="cg-close" data-testid="cg-download-close" aria-label="Close" onClick={() => setDownloadDone(null)}>
              <span aria-hidden="true">×</span>
            </button>
            <p className="cg-download-title">✓ Picture downloaded</p>
            <p className="cg-download-sub">Your picture is ready to keep or print. Keep coloring this picture, or pick another one.</p>
          </div>
        )}
        <div className="cg-progress" aria-live="polite">
          <div className="cg-progress-bar"><div style={{ width: `${total ? (colored / total) * 100 : 0}%` }} /></div>
          <div className="cg-progress-text">
            {colored} of {total} parts colored
            {mode === 'numbers' && numbers.length ? ` · ${numbersMatched} number matches` : ''}
          </div>
        </div>
        {mode === 'numbers' ? (
          <div className="cg-palette cg-palette-numbers" aria-label="Number colors">
            {NUMBER_COLORS.map((c) => (
              <button key={c.n} type="button" aria-label={`${c.n} — ${c.name}`} title={`${c.n} — ${c.name}`}
                className={'cg-swatch cg-swatch-num' + (numberColor === c.n ? ' selected' : '')}
                style={{ background: c.hex }} onClick={() => { setNumberColor(c.n); pop(600); }}>
                <span>{c.n}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="cg-palette" aria-label="Color palette">
            {paletteColors.map((c) => (
              <button key={c.hex} type="button" aria-label={c.name} title={c.name}
                className={'cg-swatch' + (!rainbow && color === c.hex ? ' selected' : '')}
                style={{ background: c.hex }} onClick={() => { setColor(c.hex); setRainbow(false); pop(600); }} />
            ))}
            {rainbowUnlocked && (
              <button type="button" aria-label="Rainbow colors" title="Rainbow colors"
                className={'cg-swatch cg-swatch-rainbow' + (rainbow ? ' selected' : '')}
                onClick={() => { setRainbow(true); pop(700); }} />
            )}
          </div>
        )}
        {page.ageBand === '9-12' && mode !== 'numbers' && (
          <div className="cg-patterns" aria-label="Fill patterns">
            {FILL_PATTERNS.map((p) => (
              <button key={p.id} type="button" className={'cg-tool' + (pattern === p.id ? ' active' : '')}
                onClick={() => setPattern(p.id)}>{p.label}</button>
            ))}
          </div>
        )}
        <div className="cg-tools">
          <button type="button" className={'cg-tool' + (mode === 'fill' ? ' active' : '')} onClick={() => setMode('fill')}>Fill</button>
          <button type="button" className={'cg-tool' + (mode === 'paint' ? ' active' : '')} onClick={() => setMode('paint')}>Paint-drag</button>
          {page.colorByNumber && (
            <button type="button" className={'cg-tool' + (mode === 'numbers' ? ' active' : '')} onClick={() => setMode('numbers')}>Numbers</button>
          )}
          <button type="button" className="cg-tool" onClick={undo} disabled={!history.length}>Undo</button>
          <button type="button" className={'cg-tool' + (confirmReset ? ' cg-tool-confirm' : '')}
            onClick={resetColors} disabled={colored === 0 && !confirmReset}
            aria-label={confirmReset ? 'Tap again to clear all colors on this picture' : 'Reset colors — clear all coloring on this picture'}>
            {confirmReset ? 'Tap again to clear all' : '↺ Reset colors'}
          </button>
          <button type="button" className="cg-tool cg-tool-download" onClick={downloadPng}
            disabled={downloading || !pageSvg}
            aria-label="Download your picture as a PNG image">
            {downloading ? 'Preparing…' : '⬇ Download'}
          </button>
          <button type="button" className="cg-tool" onClick={surprise}>Surprise colors</button>
          <button type="button" className="cg-tool" onClick={() => setSoundOn((s) => !s)} aria-pressed={soundOn}>
            {soundOn ? 'Sound on' : 'Sound off'}
          </button>
          <button type="button" className="cg-tool" onClick={() => setPage(null)}>All pictures</button>
        </div>
        {mode === 'numbers' && (
          <p className="cg-hint">Find the number on each part, then tap the same number color. Any color works — matching numbers earns a bonus star.</p>
        )}
      </div>
      {parentsArea}
    </div>
  );
}

function PageThumb({ page }: { page: GamePage }) {
  const svg = usePageSvg(page);
  if (page.thumbUrl) return <img src={page.thumbUrl} alt="" className="cg-thumb-img" loading="lazy" />;
  if (!svg) return <span className="cg-thumb-missing" aria-hidden="true">🎨</span>;
  return (
    <svg viewBox="0 0 800 600" className="cg-thumb" aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

function ParentsArea({ gateOpen, gate, gateAnswer, gateMsg, parentsOpen, parentLinks, bookTitles, settings, licenseEnabled, onOpenGate, onAnswer, onSubmit }: {
  gateOpen: boolean;
  gate: { a: number; b: number } | null;
  gateAnswer: string;
  gateMsg: string;
  parentsOpen: boolean;
  parentLinks: GameParentLink[];
  bookTitles: Record<string, string>;
  settings: GameSettings;
  licenseEnabled?: boolean;
  onOpenGate: () => void;
  onAnswer: (v: string) => void;
  onSubmit: () => void;
}) {
  const books = parentLinks.filter((l) => l.kind === 'book');
  const internal = parentLinks.filter((l) => l.kind === 'internal');
  const amazon = parentLinks.filter((l) => l.kind === 'amazon');
  return (
    <div className="cg-parents">
      {!parentsOpen && (
        <button type="button" className="cg-tool cg-parents-btn" onClick={onOpenGate}>For parents</button>
      )}
      {gateOpen && gate && !parentsOpen && (
        <div className="cg-gate">
          <p><strong>Grown-ups only:</strong> what is {gate.a} + {gate.b}?</p>
          <div className="cg-gate-row">
            <input inputMode="numeric" aria-label="Answer" value={gateAnswer}
              onChange={(e) => onAnswer(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') onSubmit(); }} />
            <button type="button" className="cg-tool" onClick={onSubmit}>Open</button>
          </div>
          {gateMsg && <p className="cg-gate-msg" role="alert">{gateMsg}</p>}
        </div>
      )}
      {parentsOpen && (
        <div className="cg-shelf">
          <h2>{settings.parentsHeading}</h2>
          <p>{settings.parentsIntro} {DISCLOSURE}</p>
          {books.length > 0 && (
            <>
              <h3>Kids coloring books we recommend</h3>
              <ul className="cg-shelf-list">
                {books.map((l) => (
                  <li key={l.id}><Link href={`/books/${l.bookSlug}`}>{bookTitles[l.bookSlug] || l.label}</Link></li>
                ))}
              </ul>
            </>
          )}
          {internal.length > 0 && (
            <>
              <h3>More to explore</h3>
              <ul className="cg-shelf-list">
                {internal.map((l) => (
                  <li key={l.id}><Link href={l.href}>{l.label}</Link></li>
                ))}
              </ul>
            </>
          )}
          {amazon.length > 0 && (
            <>
              <h3>Art supplies on Amazon</h3>
              <div className="cg-shelf-links">
                {amazon.map((l) => (
                  <TrackedAmazonLink key={l.id} href={l.href} label={`Play parents: ${l.label}`} className="btn gold small">
                    {l.label}
                  </TrackedAmazonLink>
                ))}
              </div>
            </>
          )}
          {licenseEnabled && (
            <LicenseCta testId="parent-license-cta"
              text="Use these designs in products you sell — coloring books, worksheets, classroom packs and more. One payment, no expiry, and licensed downloads carry no watermark." />
          )}
          <p className="cg-shelf-note">
            This game collects no personal information from children: no accounts, no chat, no ads in the play area.
            Stars, stickers and saved pictures stay on your device. See our <Link href="/privacy">Privacy Policy</Link>.
          </p>
        </div>
      )}
    </div>
  );
}

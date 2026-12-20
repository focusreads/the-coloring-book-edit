'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AGE_BANDS, BLANK_FILL, FILL_PATTERNS, GAME_COLORS, STARTER_SVG_BY_SLUG, emptyProgress, emptyReveal, nextUnlock,
  pageUnlocked, sanitizeSvg, starsForFinish, stickerCount, totalStars, unlockedPalettes,
  type AgeBand, type FillPattern, type GalleryItem, type GameCategory, type GamePage, type GameParentLink,
  type GameSettings, type ProgressState,
} from '@/lib/coloring-game/game';
import {
  LETTER_JPG_SIZE, TWIN_VARIANT_NAMES, buildTwinSheetSvg, nextTwinVariant,
  twinEnabledVariants, twinPictureIncluded, twinVariantFills, type TwinOrientation,
} from '@/lib/coloring-game/color-twin';
import {
  bandPages, completeReveal, completedSlugs, isRevealed, migrateReveal,
  parseRevealState, revealedPagesFor,
} from '@/lib/coloring-game/reveal';
import { TrackedAmazonLink } from '@/components/site';
import { LicenseCta } from '@/components/license-code';
import { authorizeDownload, drawWatermarkStrip } from '@/lib/license/watermark';
import { DISCLOSURE } from '@/lib/seed';

/**
 * Color Twin (sir's order 2026-12-19) — one US Letter sheet, two
 * panels of the same picture. LEFT: fixed black-and-white line art
 * (never changes, not touchable). RIGHT: the child's editable
 * coloring. Generate fills the right panel with curated,
 * subject-appropriate colors — hand-prepared and visually verified,
 * no AI artwork — and every press moves to a different variation.
 * One button flips the sheet between landscape and portrait; the
 * colors already applied stay put. The finished sheet downloads as
 * a print-ready JPG (US Letter, 600 DPI). Stars, stickers and My
 * Gallery are shared with Play & Color (same device storage).
 */

export interface TwinProps {
  pages: GamePage[];
  categories: GameCategory[];
  parentLinks: GameParentLink[];
  settings: GameSettings;
  bookTitles: Record<string, string>;
  /** Commercial License feature on/off (parent-shelf offer). */
  licenseEnabled?: boolean;
}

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
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch { /* storage full: ignore */ }
}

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

const isPatternFill = (v: string) => v.startsWith('pattern:');
function patternDefsFor(fills: Record<number, string>): string {
  const defs = new Map<string, string>();
  for (const v of Object.values(fills)) {
    if (!isPatternFill(v)) continue;
    const [, pid, hex] = v.split(':');
    const id = `ct-pat-${pid}-${hex.replace('#', '')}`;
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
  return `url(#ct-pat-${pid}-${hex.replace('#', '')})`;
};

export default function ColorTwin({ pages, categories, parentLinks, settings, bookTitles, licenseEnabled = false }: TwinProps) {
  const twinPages = useMemo(
    () => pages.filter((p) => twinPictureIncluded(p.slug, settings)),
    [pages, settings],
  );
  const [category, setCategory] = useState<string>('All');
  const [page, setPage] = useState<GamePage | null>(null);
  const [orientation, setOrientation] = useState<TwinOrientation>('landscape');
  const [color, setColor] = useState(GAME_COLORS[0].hex);
  const [pattern, setPattern] = useState<FillPattern>('solid');
  const [rainbow, setRainbow] = useState(false);
  const [fills, setFills] = useState<Record<number, string>>({});
  const [history, setHistory] = useState<Record<number, string>[]>([]);
  const [variant, setVariant] = useState(-1);
  const [usedGenerate, setUsedGenerate] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [cheer, setCheer] = useState<{ stars: number; newSticker: boolean; unlockedTitle?: string } | null>(null);
  const [ageBand, setAgeBand] = useState<AgeBand>('6-8');
  const [progressReady, setProgressReady] = useState(false);
  const [justUnlocked, setJustUnlocked] = useState<string | null>(null);
  const [unlockNote, setUnlockNote] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloadDone, setDownloadDone] = useState<{ blank: boolean; fileName: string } | null>(null);
  const [progress, setProgress] = useState<ProgressState>(emptyProgress);
  const [gateOpen, setGateOpen] = useState(false);
  const [gate, setGate] = useState<{ a: number; b: number } | null>(null);
  const [gateAnswer, setGateAnswer] = useState('');
  const [gateMsg, setGateMsg] = useState('');
  const [parentsOpen, setParentsOpen] = useState(false);
  // Commercial License offer in the parent shelf: seeded from the
  // server prop, refreshed once from the public settings endpoint.
  const [licenseOn, setLicenseOn] = useState(licenseEnabled);
  useEffect(() => {
    let cancelled = false;
    fetch('/api/license/settings')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (!cancelled && data) setLicenseOn(Boolean(data.enabled)); })
      .catch(() => { /* keep the server-seeded value */ });
    return () => { cancelled = true; };
  }, []);
  const rightRef = useRef<SVGSVGElement | null>(null);
  const paintingRef = useRef(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finishedRef = useRef(false);
  const rainbowStep = useRef(0);
  const audioRef = useRef<AudioContext | null>(null);
  const pageSvg = usePageSvg(page);

  const pop = useCallback((freq = 560) => {
    if (!soundOn) return;
    try {
      audioRef.current = audioRef.current || new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const ctx = audioRef.current;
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

  useEffect(() => {
    const loaded = loadProgress();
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
  /* Progressive reveal (2026-12-19), shared with Play & Color:
   * age-first picker, finishing a sheet reveals the next surprise,
   * Previous/Next stay inside the revealed set. Reveal applies
   * only after saved progress loads, so the server-rendered page
   * keeps the full library for search engines. Reveal math runs
   * over the full picture list (same counts as Play & Color); the
   * twin picker then shows the revealed pictures that have Color
   * Twin color ideas. */
  const revealOn = settings.revealEnabled && progressReady;
  const completed = useMemo(() => completedSlugs(progress), [progress]);
  const twinBandList = useMemo(() => bandPages(twinPages, ageBand), [twinPages, ageBand]);
  const revealedTwinList = useMemo(
    () => (revealOn
      ? revealedPagesFor(pages, ageBand, progress.reveal, settings, completed)
        .filter((p) => twinPages.some((x) => x.slug === p.slug))
      : twinBandList),
    [revealOn, pages, ageBand, progress.reveal, settings, completed, twinPages, twinBandList],
  );
  const hiddenCount = revealOn ? twinBandList.length - revealedTwinList.length : 0;
  const bandCategories = useMemo(
    () => categories.filter((c) => revealedTwinList.some((p) => p.categorySlug === c.slug)),
    [categories, revealedTwinList],
  );
  const effectiveCategory = category !== 'All' && bandCategories.some((c) => c.slug === category) ? category : 'All';
  const visiblePages = useMemo(() => (revealOn
    ? revealedTwinList.filter((p) => effectiveCategory === 'All' || p.categorySlug === effectiveCategory)
    : twinPages.filter((p) => category === 'All' || p.categorySlug === category)),
  [revealOn, revealedTwinList, effectiveCategory, twinPages, category]);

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
  const enabledVariants = useMemo(
    () => (page ? twinEnabledVariants(page.slug, settings) : []),
    [page, settings],
  );
  /* Previous/Next wrap inside the revealed set of the current
   * picture's age band (category filter respected when the current
   * picture is inside it), skipping sticker-locked bonus pictures. */
  const navList = useMemo(() => {
    if (!page) return visiblePages;
    if (revealOn) {
      const bandRevealed = revealedPagesFor(pages, page.ageBand, progress.reveal, settings, completed)
        .filter((p) => twinPages.some((x) => x.slug === p.slug));
      const inCategory = effectiveCategory === 'All'
        ? bandRevealed
        : bandRevealed.filter((p) => p.categorySlug === effectiveCategory);
      return inCategory.some((p) => p.slug === page.slug) ? inCategory : bandRevealed;
    }
    return visiblePages.some((p) => p.slug === page.slug) ? visiblePages : twinPages;
  }, [page, revealOn, pages, progress.reveal, settings, completed, twinPages, effectiveCategory, visiblePages]);
  const adjacentPage = (direction: 1 | -1): GamePage | null => {
    if (!page || navList.length < 2) return null;
    const idx = navList.findIndex((p) => p.slug === page.slug);
    if (idx < 0) return null;
    for (let step = 1; step < navList.length; step++) {
      const candidate = navList[((idx + direction * step) % navList.length + navList.length) % navList.length];
      if (pageUnlocked(candidate, stickers)) return candidate;
    }
    return null;
  };
  const previousPage = adjacentPage(-1);
  const nextPage = adjacentPage(1);

  const total = page ? page.regionCount : 0;
  const colored = useMemo(
    () => Object.values(fills).filter((c) => c.toLowerCase() !== BLANK_FILL).length,
    [fills],
  );

  /* Paint the RIGHT panel only. The left panel is rendered once
   * with every fill blank and is never touched by coloring code. */
  const applyRight = useCallback(() => {
    const svg = rightRef.current;
    if (!svg || !page) return;
    let defs = svg.querySelector('defs[data-ct]');
    if (!defs) {
      defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      defs.setAttribute('data-ct', '1');
      svg.insertBefore(defs, svg.firstChild);
    }
    defs.innerHTML = patternDefsFor(fills);
    svg.querySelectorAll('.region').forEach((el, i) => {
      el.setAttribute('fill', renderFill(fills[i] || BLANK_FILL));
    });
  }, [fills, page]);
  useLayoutEffect(() => { applyRight(); });

  const pushHistory = useCallback((snapshot: Record<number, string>) => {
    setHistory((h) => [...h.slice(-49), snapshot]);
  }, []);

  const currentFillValue = useCallback((): string => {
    if (rainbow && rainbowUnlocked) {
      rainbowStep.current += 1;
      return `hsl(${(rainbowStep.current * 47) % 360},85%,60%)`;
    }
    return pattern === 'solid' ? color : `pattern:${pattern}:${color}`;
  }, [color, pattern, rainbow, rainbowUnlocked]);

  const fillRegion = useCallback((idx: number) => {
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
    const svg = rightRef.current;
    if (!svg) return null;
    const target = (e.target as Element).closest?.('.region');
    if (!target) return null;
    const idx = Array.from(svg.querySelectorAll('.region')).indexOf(target as Element);
    return idx >= 0 ? idx : null;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    const idx = regionIndexFromEvent(e);
    if (idx === null) return;
    e.preventDefault();
    fillRegion(idx);
    paintingRef.current = true;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!paintingRef.current) return;
    const svg = rightRef.current;
    if (!svg) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const target = el?.closest?.('.region');
    if (!target || !svg.contains(target)) return;
    const idx = Array.from(svg.querySelectorAll('.region')).indexOf(target as Element);
    if (idx >= 0) fillRegion(idx);
  };
  const stopPainting = () => { paintingRef.current = false; };

  const openPage = (p: GamePage) => {
    if (!pageUnlocked(p, stickers)) return;
    if (revealOn && !isRevealed(pages, p, progress.reveal, settings, completed)) return;
    if (justUnlocked === p.slug) setJustUnlocked(null);
    if (revealOn) setAgeBand(p.ageBand);
    setUnlockNote(false);
    setPage(p);
    setFills({});
    setHistory([]);
    setVariant(-1);
    setUsedGenerate(false);
    setCheer(null);
    setDownloadDone(null);
    finishedRef.current = false;
    if (resetTimerRef.current) { clearTimeout(resetTimerRef.current); resetTimerRef.current = null; }
    setConfirmReset(false);
    pop(660);
  };

  const goToAdjacent = (direction: 1 | -1) => {
    const target = adjacentPage(direction);
    if (target) openPage(target);
  };

  const closeDownloadDone = () => {
    setDownloadDone(null);
    pop(440);
  };

  /* Generate: curated subject colors, a different variation on
   * every press, right panel only. Fully editable afterwards. */
  const generate = () => {
    if (!page || !enabledVariants.length) return;
    const next = nextTwinVariant(variant, enabledVariants);
    pushHistory(fills);
    setFills(twinVariantFills(page.slug, next));
    setVariant(next);
    setUsedGenerate(true);
    pop(720);
  };

  const undo = () => {
    setHistory((h) => {
      if (!h.length) return h;
      setFills(h[h.length - 1]);
      return h.slice(0, -1);
    });
    pop(440);
  };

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
    setVariant(-1);
    setUsedGenerate(false);
    finishedRef.current = false;
    setCheer(null);
    pop(380);
  };

  /* Render the Letter sheet (left B&W + right colors) to a canvas. */
  const renderSheetCanvas = useCallback((blank: boolean): Promise<HTMLCanvasElement | null> => new Promise((resolve) => {
    if (!page || !pageSvg) { resolve(null); return; }
    const { width, height } = LETTER_JPG_SIZE[orientation];
    // Serialize the live panel DOM when available: the browser's
    // own serialization is strict-XML clean, unlike the raw seed
    // markup (which carries duplicate attributes).
    let sourceSvg = pageSvg;
    if (rightRef.current) {
      try { sourceSvg = new XMLSerializer().serializeToString(rightRef.current); } catch { /* keep raw */ }
    }
    const sheetSvg = buildTwinSheetSvg({
      svg: sourceSvg, fills, orientation, title: page.title, blank,
    });
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) { resolve(null); return; }
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas);
    };
    img.onerror = () => resolve(null);
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sheetSvg);
  }), [page, pageSvg, fills, orientation]);

  const downloadJpg = async (blank: boolean) => {
    if (!page || downloading) return;
    const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const canDownload = 'download' in document.createElement('a');
    const iosTab = (isIOS || !canDownload) ? window.open('', '_blank') : null;
    setDownloading(true);
    try {
      const canvas = await renderSheetCanvas(blank);
      /* Free sheets (colored and blank) carry the personal-use
       * strip while the commercial license is on; licensed devices
       * (stored code) download clean. The strip sits on the sheet's
       * bottom margin, so the JPG stays print-ready at q1.0. */
      if (canvas) {
        const auth = await authorizeDownload(blank ? 'sheet-blank' : 'sheet-colored');
        if (auth.watermark) {
          const ctx = canvas.getContext('2d');
          if (ctx) drawWatermarkStrip(ctx, canvas.width, canvas.height);
        }
      }
      const blob = canvas ? await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 1.0)) : null;
      if (!blob) { iosTab?.close(); return; }
      const url = URL.createObjectURL(blob);
      const fileName = `color-twin-${page.slug}-${orientation}${blank ? '-blank' : ''}.jpg`;
      if (iosTab) {
        iosTab.location.href = url;
      } else {
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
      window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      setCheer(null);
      setDownloadDone({ blank, fileName });
      /* Downloading a sheet that is at least half colored also
       * counts as finishing it for the reveal (sir's spec: fully
       * colored OR downloaded after coloring), once per picture. */
      if (!blank && total > 0 && colored >= Math.ceil(total / 2)) {
        const completion = completeReveal(pages, progress.reveal, settings, page.slug, completedSlugs(progress));
        if (completion.counted) {
          setProgress((prev) => {
            const next = { ...prev, reveal: completion.reveal };
            saveProgress(next);
            return next;
          });
          if (completion.unlocked) {
            setJustUnlocked(completion.unlocked.slug);
            setUnlockNote(true);
          }
        }
      }
      pop(760);
    } finally {
      setDownloading(false);
    }
  };

  /* Finish: stars + sticker + gallery save (shared with Play & Color). */
  useEffect(() => {
    if (colored < total) finishedRef.current = false;
    if (!page || total === 0 || colored !== total || finishedRef.current) return;
    finishedRef.current = true;
    const earned = starsForFinish({
      usedSurprise: usedGenerate,
      numbersMatched: 0, numbersTotal: 0, ageBand: page.ageBand,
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
    renderSheetCanvas(false).then((canvas) => {
      if (!canvas) return;
      const thumbCanvas = document.createElement('canvas');
      const scale = 480 / canvas.width;
      thumbCanvas.width = 480;
      thumbCanvas.height = Math.round(canvas.height * scale);
      const tctx = thumbCanvas.getContext('2d');
      if (!tctx) return;
      tctx.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);
      const thumb = thumbCanvas.toDataURL('image/png');
      setProgress((prev) => {
        const item: GalleryItem = {
          slug: page.slug, title: `${page.title} (Color Twin)`,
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
    <div className="cg-parents">
      {!parentsOpen && (
        <button type="button" className="cg-tool cg-parents-btn" onClick={openGate}>For parents</button>
      )}
      {gateOpen && gate && !parentsOpen && (
        <div className="cg-gate">
          <p><strong>Grown-ups only:</strong> what is {gate.a} + {gate.b}?</p>
          <div className="cg-gate-row">
            <input inputMode="numeric" aria-label="Answer" value={gateAnswer}
              onChange={(e) => setGateAnswer(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') submitGate(); }} />
            <button type="button" className="cg-tool" onClick={submitGate}>Open</button>
          </div>
          {gateMsg && <p className="cg-gate-msg" role="alert">{gateMsg}</p>}
        </div>
      )}
      {parentsOpen && (
        <div className="cg-shelf">
          <h2>{settings.parentsHeading}</h2>
          <p>{settings.parentsIntro} {DISCLOSURE}</p>
          {parentLinks.filter((l) => l.kind === 'book').length > 0 && (
            <>
              <h3>Kids coloring books we recommend</h3>
              <ul className="cg-shelf-list">
                {parentLinks.filter((l) => l.kind === 'book').map((l) => (
                  <li key={l.id}><Link href={`/books/${l.bookSlug}`}>{bookTitles[l.bookSlug] || l.label}</Link></li>
                ))}
              </ul>
            </>
          )}
          {parentLinks.filter((l) => l.kind === 'internal').length > 0 && (
            <>
              <h3>More to explore</h3>
              <ul className="cg-shelf-list">
                {parentLinks.filter((l) => l.kind === 'internal').map((l) => (
                  <li key={l.id}><Link href={l.href}>{l.label}</Link></li>
                ))}
              </ul>
            </>
          )}
          {parentLinks.filter((l) => l.kind === 'amazon').length > 0 && (
            <>
              <h3>Art supplies on Amazon</h3>
              <div className="cg-shelf-links">
                {parentLinks.filter((l) => l.kind === 'amazon').map((l) => (
                  <TrackedAmazonLink key={l.id} href={l.href} label={`Color Twin parents: ${l.label}`} className="btn gold small">
                    {l.label}
                  </TrackedAmazonLink>
                ))}
              </div>
            </>
          )}
          {licenseOn && (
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

  if (!page) {
    return (
      <div className="cg-root">
        <div className="cg-progress-strip" aria-label="Your coloring progress">
          <span className="cg-chip">★ {stars} stars</span>
          <span className="cg-chip">🏅 {stickers} stickers</span>
          <span className="cg-chip">🖼 {progress.gallery.length} in My Gallery</span>
          {upcoming && <span className="cg-chip cg-chip-next">{upcoming.stickers - stickers} more sticker{upcoming.stickers - stickers === 1 ? '' : 's'} to unlock {upcoming.label}</span>}
        </div>
        {revealOn && (
          <div className="cg-age-picker" role="tablist" aria-label="Choose your age">
            {AGE_BANDS.map((a) => {
              const bandTotal = bandPages(twinPages, a.id).length;
              const bandRevealed = revealedPagesFor(pages, a.id, progress.reveal, settings, completed)
                .filter((p) => twinPages.some((x) => x.slug === p.slug)).length;
              return (
                <button key={a.id} type="button" role="tab" aria-selected={ageBand === a.id}
                  data-testid={`ct-age-${a.id}`}
                  className={'cg-age-btn' + (ageBand === a.id ? ' active' : '')}
                  onClick={() => chooseBand(a.id)}>
                  {a.label}
                  <span className="cg-age-btn-sub">{bandRevealed} open{bandTotal - bandRevealed > 0 ? ` · ${bandTotal - bandRevealed} surprises` : ''}</span>
                </button>
              );
            })}
          </div>
        )}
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
        {visiblePages.length ? (
          <div className="cg-grid">
            {visiblePages.map((p) => {
              const locked = !pageUnlocked(p, stickers);
              const earned = progress.stars[p.slug] || 0;
              return (
                <button key={p.slug} type="button" className={'cg-card' + (locked ? ' cg-locked' : '') + (justUnlocked === p.slug ? ' cg-card-new' : '')}
                  onClick={() => openPage(p)} disabled={locked}
                  aria-label={locked ? `${p.title} — earn ${p.unlockStickers} stickers to unlock` : `Open ${p.title} Color Twin sheet`}>
                  <TwinThumb page={p} />
                  <span className="cg-card-title">{p.title}</span>
                  <span className="cg-card-meta">
                    Ages {p.ageBand} · twin sheet · 5 color ideas
                    {earned ? ` · ${'★'.repeat(earned)}` : ''}
                  </span>
                  {locked && <span className="cg-lock-badge">🔒 Earn {p.unlockStickers} stickers to unlock</span>}
                  {justUnlocked === p.slug && <span className="cg-new-badge">🎉 New picture!</span>}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="cg-empty">No Color Twin sheets in this group yet — new pictures are added every week.</p>
        )}
        {revealOn && hiddenCount > 0 && (
          <p className="cg-teaser" data-testid="ct-reveal-teaser" role="status">
            🎁 {hiddenCount} more surprise{hiddenCount === 1 ? '' : 's'} waiting — finish a sheet to reveal the next one!
          </p>
        )}
        {parentsArea}
      </div>
    );
  }

  return (
    <div className="cg-root">
      <div className="ct-sheet-wrap">
        <div className={`ct-sheet ct-${orientation}`} role="group" aria-label={`${page.title} Color Twin sheet`}>
          <figure className="ct-panel ct-panel-left">
            {pageSvg ? (
              <svg viewBox="0 0 800 600" className="cg-art ct-art-fixed" role="img"
                aria-label={`${page.title} black and white reference`}
                dangerouslySetInnerHTML={{ __html: pageSvg }} />
            ) : (
              <div className="cg-loading" role="status">Loading your picture…</div>
            )}
            <figcaption>Color me</figcaption>
          </figure>
          <figure className="ct-panel ct-panel-right">
            {pageSvg ? (
              <svg ref={rightRef} viewBox="0 0 800 600" className="cg-art" role="img"
                aria-label={`${page.title} — your coloring`}
                onPointerDown={onPointerDown} onPointerMove={onPointerMove}
                onPointerUp={stopPainting} onPointerLeave={stopPainting}
                dangerouslySetInnerHTML={{ __html: pageSvg }} />
            ) : (
              <div className="cg-loading" role="status">Loading your picture…</div>
            )}
            <figcaption>My colors</figcaption>
          </figure>
          {cheer && (
            <div className="cg-cheer ct-cheer" role="dialog" aria-label="Sheet finished">
              <button type="button" className="cg-close" data-testid="ct-cheer-close" aria-label="Close" onClick={() => setCheer(null)}>
                <span aria-hidden="true">×</span>
              </button>
              <span className="cg-stars" aria-hidden="true">{'★'.repeat(cheer.stars)}{'☆'.repeat(3 - cheer.stars)}</span>
              Great job! Your twin sheet is finished!
              <span className="cg-cheer-sub">
                {cheer.newSticker ? 'You earned a new sticker! ' : ''}Download your sheet as a JPG to print or keep.
              </span>
              {cheer.unlockedTitle && <span className="cg-unlock-line" data-testid="ct-unlock-line">🎉 New picture unlocked — tap Next picture to see it!</span>}
              <span className="cg-cheer-actions">
                <button type="button" className="cg-tool cg-tool-download" onClick={() => downloadJpg(false)} disabled={downloading}>
                  {downloading ? 'Preparing…' : '⬇ Download sheet (JPG)'}
                </button>
                <button type="button" className="cg-tool" onClick={() => setCheer(null)}>Keep coloring</button>
              </span>
            </div>
          )}
        </div>
        {downloadDone && (
          <div className="ct-download-done" role="status" aria-live="polite" data-testid="ct-download-done">
            <button type="button" className="cg-close" data-testid="ct-download-close" aria-label="Close" onClick={closeDownloadDone}>
              <span aria-hidden="true">×</span>
            </button>
            <p className="ct-download-title">✓ Sheet downloaded</p>
            <p className="ct-download-sub">
              {downloadDone.blank
                ? 'Your blank sheet is ready to print and color by hand.'
                : 'Your colored sheet is ready to print or keep.'}{' '}
              Keep coloring this picture, or move to another one.
            </p>
            {unlockNote && <p className="cg-unlock-line" data-testid="ct-unlock-line">🎉 New picture unlocked — tap Next picture to see it!</p>}
            <div className="ct-nav-pair ct-nav-pair-inline" aria-label="Picture navigation after download">
              <button type="button" className="cg-tool ct-nav-btn" data-testid="ct-download-prev" onClick={() => goToAdjacent(-1)} disabled={!previousPage}
                aria-label="Previous picture" title={previousPage ? `Previous picture: ${previousPage.title}` : 'Previous picture'}>
                ‹ Previous picture
              </button>
              <button type="button" className="cg-tool ct-nav-btn" data-testid="ct-download-next" onClick={() => goToAdjacent(1)} disabled={!nextPage}
                aria-label="Next picture" title={nextPage ? `Next picture: ${nextPage.title}` : 'Next picture'}>
                Next picture ›
              </button>
            </div>
          </div>
        )}
        <div className="cg-progress" aria-live="polite">
          <div className="cg-progress-bar"><div style={{ width: `${total ? (colored / total) * 100 : 0}%` }} /></div>
          <div className="cg-progress-text">
            {colored} of {total} parts colored
            {variant >= 0 ? ` · ${TWIN_VARIANT_NAMES[variant]} colors` : ''}
          </div>
        </div>
        {!downloadDone && (
          <div className="ct-nav-pair" aria-label="Picture navigation">
            <button type="button" className="cg-tool ct-nav-btn" data-testid="ct-prev" onClick={() => goToAdjacent(-1)} disabled={!previousPage}
              aria-label="Previous picture" title={previousPage ? `Previous picture: ${previousPage.title}` : 'Previous picture'}>
              ‹ Previous picture
            </button>
            <button type="button" className="cg-tool ct-nav-btn" data-testid="ct-next" onClick={() => goToAdjacent(1)} disabled={!nextPage}
              aria-label="Next picture" title={nextPage ? `Next picture: ${nextPage.title}` : 'Next picture'}>
              Next picture ›
            </button>
          </div>
        )}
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
        {page.ageBand === '9-12' && (
          <div className="cg-patterns" aria-label="Fill patterns">
            {FILL_PATTERNS.map((p) => (
              <button key={p.id} type="button" className={'cg-tool' + (pattern === p.id ? ' active' : '')}
                onClick={() => setPattern(p.id)}>{p.label}</button>
            ))}
          </div>
        )}
        <div className="cg-tools">
          <button type="button" className="cg-tool ct-generate" onClick={generate} disabled={!pageSvg || !enabledVariants.length}
            aria-label="Generate colors for the right picture">
            ✨ Generate colors
          </button>
          <button type="button" className="cg-tool" onClick={() => { setOrientation((o) => (o === 'landscape' ? 'portrait' : 'landscape')); pop(520); }}
            aria-label={`Switch sheet to ${orientation === 'landscape' ? 'portrait' : 'landscape'}`}>
            {orientation === 'landscape' ? 'Switch to Portrait' : 'Switch to Landscape'}
          </button>
          <button type="button" className="cg-tool" onClick={undo} disabled={!history.length}>Undo</button>
          <button type="button" className={'cg-tool' + (confirmReset ? ' cg-tool-confirm' : '')}
            onClick={resetColors} disabled={colored === 0 && !confirmReset}
            aria-label={confirmReset ? 'Tap again to clear all colors on the right picture' : 'Reset colors — clear the right picture'}>
            {confirmReset ? 'Tap again to clear all' : '↺ Reset colors'}
          </button>
          <button type="button" className="cg-tool cg-tool-download" onClick={() => downloadJpg(false)}
            disabled={downloading || !pageSvg}
            aria-label="Download the full sheet as a JPG">
            {downloading ? 'Preparing…' : '⬇ Download sheet (JPG)'}
          </button>
          <button type="button" className="cg-tool" onClick={() => downloadJpg(true)}
            disabled={downloading || !pageSvg}
            aria-label="Download a blank sheet to print and color by hand">
            ⬇ Blank sheet (JPG)
          </button>
          <button type="button" className="cg-tool" onClick={() => setSoundOn((s) => !s)} aria-pressed={soundOn}>
            {soundOn ? 'Sound on' : 'Sound off'}
          </button>
          <button type="button" className="cg-tool" onClick={() => { setDownloadDone(null); setPage(null); }}>All pictures</button>
        </div>
        <p className="cg-hint">
          The left picture stays black and white. Color the right picture yourself, or tap
          Generate colors — every tap brings a new set of colors made for this picture.
          You can still change any color afterwards.
        </p>
      </div>
      {parentsArea}
    </div>
  );
}

function TwinThumb({ page }: { page: GamePage }) {
  const svg = usePageSvg(page);
  if (page.thumbUrl) return <img src={page.thumbUrl} alt="" className="cg-thumb-img" loading="lazy" />;
  if (!svg) return <span className="cg-thumb-missing" aria-hidden="true">🎨</span>;
  return (
    <svg viewBox="0 0 800 600" className="cg-thumb" aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

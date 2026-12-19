import {
  AGE_BANDS, sortGamePages,
  type AgeBand, type GamePage, type GameSettings, type ProgressState, type RevealState,
} from './game';

/**
 * Age-based progressive reveal (sir's order 2026-12-19, research-
 * backed): kids pick an age band first and see only that band's
 * pictures; finishing a picture reveals the next one as a surprise,
 * so the library keeps its attraction instead of showing everything
 * at once. Research basis (2026-12-19): choice-overload studies
 * show younger children are overwhelmed by large choice sets while
 * older children enjoy more options (Schupak & Peer, Hebrew
 * University, 442 children aged 4.5–11), and visible progression
 * systems raise persistence and return visits in kids' apps.
 * Guardrails from the same research: colors and tools are NEVER
 * locked, there are no streaks, countdowns or loss mechanics — the
 * unlock is a surprise reveal, not a payment.
 *
 * Reveal is a client-side visual state only. The server payload,
 * sitemap and metadata still carry every published picture, so
 * search engines see the full library exactly as before.
 *
 * State lives inside the shared ProgressState (localStorage key
 * `tcbe-game-progress-v1`) so Play & Color and Color Twin share one
 * progress store, one reveal state, and one completion history.
 */

/** Research-backed starting counts (sir approved 2026-12-19). */
export const DEFAULT_REVEAL_START_COUNTS: Record<AgeBand, number> = {
  '3-5': 3,
  '6-8': 4,
  '9-12': 6,
};

const clampCount = (v: unknown, fallback: number): number => {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(50, Math.max(1, Math.floor(n)));
};

/** Parse Admin-saved starting counts; anything invalid falls back. */
export function parseRevealStartCounts(value: unknown): Record<AgeBand, number> {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return {
    '3-5': clampCount(v['3-5'], DEFAULT_REVEAL_START_COUNTS['3-5']),
    '6-8': clampCount(v['6-8'], DEFAULT_REVEAL_START_COUNTS['6-8']),
    '9-12': clampCount(v['9-12'], DEFAULT_REVEAL_START_COUNTS['9-12']),
  };
}

/** Validate a stored reveal state; returns null when unusable. */
export function parseRevealState(value: unknown): RevealState | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  const revealedRaw = (v.revealed && typeof v.revealed === 'object' ? v.revealed : {}) as Record<string, unknown>;
  const revealed = {
    '3-5': clampCount(revealedRaw['3-5'], 0),
    '6-8': clampCount(revealedRaw['6-8'], 0),
    '9-12': clampCount(revealedRaw['9-12'], 0),
  } as Record<AgeBand, number>;
  // clampCount floors at 1; a stored 0 simply means "use the start count".
  const counted = Array.isArray(v.counted)
    ? v.counted.filter((x): x is string => typeof x === 'string')
    : [];
  const lastBand: AgeBand = v.lastBand === '3-5' || v.lastBand === '9-12' ? v.lastBand : '6-8';
  return { revealed, counted, lastBand };
}

/** Pictures of one age band in reveal order (sortOrder, then title). */
export function bandPages(pages: GamePage[], band: AgeBand): GamePage[] {
  return sortGamePages(pages.filter((p) => p.ageBand === band));
}

/** Slugs the child has finished at least once (sticker = finished). */
export function completedSlugs(progress: ProgressState): Set<string> {
  return new Set(Object.keys(progress.stickers).filter((k) => progress.stickers[k]));
}

const startCount = (settings: GameSettings, band: AgeBand): number =>
  clampCount(settings.revealStartCounts?.[band], DEFAULT_REVEAL_START_COUNTS[band]);

/**
 * The revealed pictures of a band, in order. Revealed = the first
 * `count` pictures of the band PLUS every already-completed picture
 * of the band (legacy visitors keep everything they finished under
 * the old full-picker system). When progressive reveal is OFF in
 * Admin, every picture of the band is revealed.
 */
export function revealedPagesFor(
  pages: GamePage[],
  band: AgeBand,
  reveal: RevealState,
  settings: GameSettings,
  completed: Set<string>,
): GamePage[] {
  const bandList = bandPages(pages, band);
  if (!settings.revealEnabled) return bandList;
  const count = Math.min(
    bandList.length,
    Math.max(startCount(settings, band), reveal.revealed[band] || 0),
  );
  const prefix = new Set(bandList.slice(0, count).map((p) => p.slug));
  return bandList.filter((p) => prefix.has(p.slug) || completed.has(p.slug));
}

/** How many pictures of the band are still hidden surprises. */
export function hiddenCountFor(
  pages: GamePage[],
  band: AgeBand,
  reveal: RevealState,
  settings: GameSettings,
  completed: Set<string>,
): number {
  return bandPages(pages, band).length - revealedPagesFor(pages, band, reveal, settings, completed).length;
}

export function isRevealed(
  pages: GamePage[],
  page: GamePage,
  reveal: RevealState,
  settings: GameSettings,
  completed: Set<string>,
): boolean {
  return revealedPagesFor(pages, page.ageBand, reveal, settings, completed)
    .some((p) => p.slug === page.slug);
}

/**
 * First-run migration for visitors from the old full-picker system:
 * every picture they already finished stays revealed and counts as
 * already-counted, so replays never double-advance the reveal.
 */
export function migrateReveal(progress: ProgressState): RevealState {
  const completed = completedSlugs(progress);
  return {
    revealed: { '3-5': 0, '6-8': 0, '9-12': 0 },
    counted: [...completed],
    lastBand: '6-8',
  };
}

export interface CompletionResult {
  reveal: RevealState;
  /** The picture this completion revealed, or null when none. */
  unlocked: GamePage | null;
  /** True when this completion advanced the reveal (first finish). */
  counted: boolean;
}

/**
 * Record a finished picture. The first finish of a picture advances
 * its band's reveal by one (the next picture in order appears);
 * replays never advance it again. `completedBefore` is the sticker
 * set BEFORE this finish is recorded.
 */
export function completeReveal(
  pages: GamePage[],
  reveal: RevealState,
  settings: GameSettings,
  slug: string,
  completedBefore: Set<string>,
): CompletionResult {
  if (reveal.counted.includes(slug)) return { reveal, unlocked: null, counted: false };
  const page = pages.find((p) => p.slug === slug);
  const counted = [...reveal.counted, slug];
  if (!page) return { reveal: { ...reveal, counted }, unlocked: null, counted: true };
  const band = page.ageBand;
  const bandList = bandPages(pages, band);
  const before = new Set(
    revealedPagesFor(pages, band, reveal, settings, completedBefore).map((p) => p.slug),
  );
  const nextCount = Math.min(
    bandList.length,
    Math.max(startCount(settings, band), reveal.revealed[band] || 0) + 1,
  );
  const nextReveal: RevealState = {
    ...reveal,
    counted,
    revealed: { ...reveal.revealed, [band]: nextCount },
  };
  const completedAfter = new Set(completedBefore);
  completedAfter.add(slug);
  const after = revealedPagesFor(pages, band, nextReveal, settings, completedAfter);
  const unlocked = after.find((p) => !before.has(p.slug) && p.slug !== slug) || null;
  return { reveal: nextReveal, unlocked, counted: true };
}

/**
 * Previous/Next navigation inside the revealed set of a band
 * (Color Twin): wraps within revealed pictures only, skipping any
 * picture the sticker bonus-lock still holds closed.
 */
export function adjacentRevealed(
  pages: GamePage[],
  band: AgeBand,
  reveal: RevealState,
  settings: GameSettings,
  completed: Set<string>,
  currentSlug: string,
  direction: 1 | -1,
  isOpen: (p: GamePage) => boolean,
): GamePage | null {
  const list = revealedPagesFor(pages, band, reveal, settings, completed);
  if (list.length < 2) return null;
  const idx = list.findIndex((p) => p.slug === currentSlug);
  if (idx < 0) return null;
  for (let step = 1; step < list.length; step++) {
    const candidate = list[((idx + direction * step) % list.length + list.length) % list.length];
    if (isOpen(candidate)) return candidate;
  }
  return null;
}

/** Age bands that currently hold at least one published picture. */
export function bandsWithPages(pages: GamePage[]): AgeBand[] {
  return AGE_BANDS.map((a) => a.id).filter((band) => pages.some((p) => p.ageBand === band));
}

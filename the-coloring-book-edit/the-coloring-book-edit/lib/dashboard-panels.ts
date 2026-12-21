/* Dashboard panel layout (owner request 2026-12-13): every Dashboard and
 * Analytics panel/card can be shown, hidden, retitled, reordered, or
 * removed from the layout by the admin, without code changes.
 *
 * Storage: site_settings key 'dashboardPanels' — an ordered array of
 * { id, visible, title, deleted }. 'deleted' means removed from the
 * layout (the underlying data source is untouched and the panel can be
 * restored from the Removed list). Unknown ids are ignored; panels
 * missing from storage fall back to their registry defaults, so new
 * panels added in future code appear automatically.
 */

export type PanelGroup =
  | 'dash-headline' | 'dash-audience' | 'dash-panels' | 'dash-content' | 'dash-side'
  | 'an-cards' | 'an-panels';

export interface PanelDef { id: string; title: string; group: PanelGroup }
export interface PanelConfig { id: string; visible: boolean; title: string; deleted: boolean }

export const PANEL_REGISTRY: PanelDef[] = [
  // Dashboard — headline stat cards
  { id: 'dash-pv-today', title: 'Page Views Today', group: 'dash-headline' },
  { id: 'dash-pv-30', title: 'Page Views (30 Days)', group: 'dash-headline' },
  { id: 'dash-pv-alltime', title: 'All-Time Page Views', group: 'dash-headline' },
  { id: 'dash-amazon-clicks', title: 'Amazon Outbound Clicks', group: 'dash-headline' },
  // Dashboard — audience cards
  { id: 'dash-unique', title: 'Unique Visitors', group: 'dash-audience' },
  { id: 'dash-sessions', title: 'Sessions', group: 'dash-audience' },
  { id: 'dash-new-returning', title: 'New vs Returning', group: 'dash-audience' },
  { id: 'dash-pv-per-session', title: 'Page Views per Session', group: 'dash-audience' },
  { id: 'dash-recorded-visitors', title: 'Recorded Visitors (all time)', group: 'dash-audience' },
  { id: 'dash-all-recorded', title: 'All Recorded (total events)', group: 'dash-audience' },
  // Dashboard — panels
  { id: 'dash-traffic-chart', title: 'Website Traffic Overview', group: 'dash-panels' },
  { id: 'dash-clicks-chart', title: 'Amazon Affiliate Clicks', group: 'dash-panels' },
  { id: 'dash-sources', title: 'Traffic Sources (30 days)', group: 'dash-panels' },
  { id: 'dash-top-pages', title: 'Top Pages (30 days)', group: 'dash-panels' },
  { id: 'dash-top-books', title: 'Most Viewed Books (30 days)', group: 'dash-panels' },
  { id: 'dash-top-articles', title: 'Top Performing Articles (30 days)', group: 'dash-panels' },
  { id: 'dash-top-categories', title: 'Best Performing Categories (30 days)', group: 'dash-panels' },
  { id: 'dash-data-health', title: 'Data Health', group: 'dash-panels' },
  // Dashboard — content cards
  { id: 'dash-content-books', title: 'Total Books', group: 'dash-content' },
  { id: 'dash-content-books-pub', title: 'Published Books', group: 'dash-content' },
  { id: 'dash-content-articles', title: 'Total Articles', group: 'dash-content' },
  { id: 'dash-content-articles-pub', title: 'Published Articles', group: 'dash-content' },
  { id: 'dash-content-categories', title: 'Total Categories', group: 'dash-content' },
  { id: 'dash-content-capybara', title: 'Capybara Products', group: 'dash-content' },
  { id: 'dash-content-subscribers', title: 'Email Subscribers', group: 'dash-content' },
  // Dashboard — side panels
  { id: 'dash-quick-actions', title: 'Quick Actions', group: 'dash-side' },
  { id: 'dash-recent-activity', title: 'Recent Activity', group: 'dash-side' },
  // Analytics — cards
  { id: 'an-pv', title: 'Page Views', group: 'an-cards' },
  { id: 'an-clicks', title: 'Amazon Outbound Clicks', group: 'an-cards' },
  { id: 'an-events', title: 'Total Analytics Events', group: 'an-cards' },
  { id: 'an-unique', title: 'Unique Visitors', group: 'an-cards' },
  { id: 'an-sessions', title: 'Sessions', group: 'an-cards' },
  { id: 'an-new-returning', title: 'New / Returning', group: 'an-cards' },
  { id: 'an-pv-per-session', title: 'Page Views per Session', group: 'an-cards' },
  // Analytics — panels
  { id: 'an-traffic-chart', title: 'Traffic Growth (page views)', group: 'an-panels' },
  { id: 'an-clicks-chart', title: 'Outbound Click Trends', group: 'an-panels' },
  { id: 'an-sources', title: 'Traffic Sources', group: 'an-panels' },
  { id: 'an-top-pages', title: 'Top Pages', group: 'an-panels' },
  { id: 'an-top-articles', title: 'Top Articles', group: 'an-panels' },
  { id: 'an-top-books', title: 'Top Books', group: 'an-panels' },
  { id: 'an-top-categories', title: 'Best Performing Categories', group: 'an-panels' },
  { id: 'an-device-note', title: 'Device / Browser / Country', group: 'an-panels' },
];

const DEF = new Map(PANEL_REGISTRY.map((p) => [p.id, p]));

export function defaultPanelConfig(): PanelConfig[] {
  return PANEL_REGISTRY.map((p) => ({ id: p.id, visible: true, title: '', deleted: false }));
}

/** Normalize stored config: keep stored order/flags, drop unknown ids,
 *  append any registry panels missing from storage with defaults. */
export function parseDashboardPanels(value: unknown): PanelConfig[] {
  const out: PanelConfig[] = [];
  const seen = new Set<string>();
  if (Array.isArray(value)) {
    for (const raw of value) {
      if (!raw || typeof raw !== 'object') continue;
      const r = raw as Record<string, unknown>;
      const id = typeof r.id === 'string' ? r.id : '';
      if (!DEF.has(id) || seen.has(id)) continue;
      seen.add(id);
      out.push({
        id,
        visible: r.visible !== false,
        title: typeof r.title === 'string' ? r.title.slice(0, 80) : '',
        deleted: r.deleted === true,
      });
    }
  }
  for (const p of PANEL_REGISTRY) if (!seen.has(p.id)) out.push({ id: p.id, visible: true, title: '', deleted: false });
  return out;
}

export function panelDef(id: string): PanelDef {
  return DEF.get(id) || { id, title: id, group: 'dash-panels' };
}

/** Panels of one group in configured order (includes hidden/deleted). */
export function groupPanels(config: PanelConfig[], group: PanelGroup): PanelConfig[] {
  return config.filter((c) => panelDef(c.id).group === group);
}

export function panelTitle(c: PanelConfig): string {
  return c.title.trim() || panelDef(c.id).title;
}

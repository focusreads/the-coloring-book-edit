'use client';
import { useEffect, useState } from 'react';
import { fetchSubscribers } from '@/lib/data';
import type { EmailSubscriber } from '@/lib/types';
import { subscribersToCsv } from '@/lib/subscribe/core';
import { download } from './admin-ui';
import type { SectionProps } from './admin-content';

/**
 * Email Subscribers (2026-12-19): readers who joined through the
 * subscribe forms (printable hub, article endings, footer) to get
 * the free coloring-pages pack and the weekly email. Reads run
 * under the signed-in admin's RLS policy — the list is never
 * public. Sending itself is a later step (free-tier sender);
 * this panel is the list of record plus CSV export.
 */
export function SubscribersSection({ notify }: SectionProps) {
  const [rows, setRows] = useState<EmailSubscriber[]>([]);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  const load = async () => {
    setState('loading');
    const res = await fetchSubscribers();
    if (res.ok) { setRows(res.rows); setState('ok'); } else setState('error');
  };
  useEffect(() => { void load(); }, []);
  const active = rows.filter((r) => r.status === 'subscribed');
  const exportCsv = () => {
    download('email-subscribers.csv', subscribersToCsv(rows), 'text/csv');
    notify(`Exported ${rows.length} subscriber(s) to CSV.`);
  };
  return (
    <div className="a-panel">
      <h2>Email Subscribers</h2>
      <p className="hint">People who joined the weekly free-coloring-pages email through the website forms. The list is private — it is never shown on the public site. Export the CSV to send the weekly email from your sender.</p>
      <div className="a-row" style={{ margin: '10px 0' }}>
        <button className="a-btn" onClick={() => void load()}>Refresh</button>
        <button className="a-btn dark" onClick={exportCsv} disabled={state !== 'ok' || rows.length === 0}>Export CSV</button>
        <span style={{ color: '#A0A6B2' }}>{state === 'ok' ? `${active.length} subscribed · ${rows.length} total` : ''}</span>
      </div>
      {state === 'loading' && <p style={{ color: '#A0A6B2' }}>Loading subscribers…</p>}
      {state === 'error' && <p style={{ color: '#E8A0A0' }}>Subscribers could not be loaded right now. Please use Refresh to try again.</p>}
      {state === 'ok' && rows.length === 0 && <p style={{ color: '#A0A6B2' }}>No subscribers yet. New signups from the website forms will appear here.</p>}
      {state === 'ok' && rows.length > 0 && (
        <div className="a-table-wrap"><table className="a-table">
          <thead>
            <tr><th>Email</th><th>Source</th><th>Status</th><th>Subscribed</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.email}</td>
                <td>{r.source}</td>
                <td><span style={{ color: r.status === 'subscribed' ? '#9CC5A5' : '#A0A6B2' }}>{r.status}</span></td>
                <td>{r.date}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </div>
  );
}

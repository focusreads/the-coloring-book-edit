'use client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

export interface FieldDef {
  key: string; label: string; type?: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox' | 'url' | 'email';
  options?: (string | { value: string; label: string })[]; required?: boolean; rows?: number; full?: boolean; placeholder?: string;
  /** Optional one-click helpers under a textarea: appends `snippet` to the
   *  field value (used for internal-link markup in article content). */
  insertLinks?: { label: string; snippet: string }[];
}
export function EntityForm({ fields, initial, onSave, onCancel, saveLabel = 'Save', externalValues }: {
  fields: FieldDef[]; initial: Record<string, unknown>;
  onSave: (values: Record<string, unknown>) => string | void; onCancel: () => void; saveLabel?: string;
  /** Values owned by the parent that can change after the form opens
   *  (e.g. an image uploaded beside the form). When one actually changes,
   *  it is merged into the form state so Save cannot overwrite it with the
   *  stale value captured when the form first rendered. Typing in the
   *  field afterwards is not overwritten, because unchanged external
   *  values are ignored. */
  externalValues?: Record<string, unknown>;
}) {
  const [values, setValues] = useState<Record<string, unknown>>({ ...initial });
  const prevExternal = useRef(externalValues);
  useEffect(() => {
    if (!externalValues) return;
    const changed = Object.entries(externalValues)
      .filter(([k, v]) => prevExternal.current?.[k] !== v);
    prevExternal.current = externalValues;
    if (changed.length) {
      setValues((prev) => ({ ...prev, ...Object.fromEntries(changed) }));
    }
  }, [externalValues]);
  const [error, setError] = useState('');
  const set = (k: string, v: unknown) => setValues({ ...values, [k]: v });
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    for (const f of fields) {
      const v = values[f.key];
      if (f.required && (v === undefined || String(v).trim() === '')) { setError(`${f.label} is required.`); return; }
      if (f.type === 'url' && v && !/^(https?:\/\/|data:image\/|\/)/i.test(String(v))) { setError(`${f.label} must start with http://, https:// or / (site image path)`); return; }
      if (f.type === 'email' && v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v))) { setError(`${f.label} must be a valid email address.`); return; }
    }
    const err = onSave(values);
    if (err) setError(err);
  };
  return (
    <form className="a-form" onSubmit={submit}>
      {fields.map((f) => (
        <div key={f.key} className={f.full || f.type === 'textarea' ? 'full' : ''}>
          <label htmlFor={'f-' + f.key}>{f.label}{f.required ? ' *' : ''}</label>
          {f.type === 'textarea' ? (
            <>
              <textarea id={'f-' + f.key} rows={f.rows || 4} value={String(values[f.key] ?? '')}
                onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} />
              {f.insertLinks && f.insertLinks.length > 0 && (
                <div className="a-row" style={{ marginTop: 8, flexWrap: 'wrap' }}>
                  <span style={{ color: '#A0A6B2', fontSize: 13 }}>Insert internal link:</span>
                  {f.insertLinks.map((l) => (
                    <button key={l.snippet} type="button" className="a-btn dark small"
                      onClick={() => {
                        const cur = String(values[f.key] ?? '');
                        set(f.key, cur + (cur && !/\s$/.test(cur) ? ' ' : '') + l.snippet);
                      }}>{l.label}</button>
                  ))}
                </div>
              )}
            </>
          ) : f.type === 'select' ? (
            <select id={'f-' + f.key} value={String(values[f.key] ?? '')} onChange={(e) => set(f.key, e.target.value)}>
              {(f.options || []).map((o) => typeof o === 'string'
                ? <option key={o} value={o}>{o}</option>
                : <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : f.type === 'checkbox' ? (
            <label className="toggle"><input id={'f-' + f.key} type="checkbox" checked={Boolean(values[f.key])}
              onChange={(e) => set(f.key, e.target.checked)} /> Yes</label>
          ) : (
            <input id={'f-' + f.key} type={f.type || 'text'} value={String(values[f.key] ?? '')}
              onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} />
          )}
        </div>
      ))}
      {error && <p className="a-msg err full" role="alert">{error}</p>}
      <div className="a-row full" style={{ marginTop: 20 }}>
        <button className="a-btn" type="submit">{saveLabel}</button>
        <button className="a-btn dark" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

export function SearchBar({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return <input className="a-search" style={{ marginLeft: 0 }} type="search" value={value}
    onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder} />;
}

export function LineChart({ title, points, color = '#B9A27A' }: { title: string; points: { label: string; value: number }[]; color?: string }) {
  const max = Math.max(1, ...points.map((p) => p.value));
  const w = 560, h = 180, pad = 28;
  const step = points.length > 1 ? (w - pad * 2) / (points.length - 1) : 0;
  const coords = points.map((p, i) => [pad + i * step, h - pad - (p.value / max) * (h - pad * 2)] as const);
  const path = coords.map((c, i) => `${i ? 'L' : 'M'}${c[0].toFixed(1)},${c[1].toFixed(1)}`).join(' ');
  return (
    <div>
      <h3 style={{ marginBottom: 10 }}>{title}</h3>
      <svg className="chart" viewBox={`0 0 ${w} ${h}`} role="img" aria-label={title}>
        <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="#2C3345" />
        <path d={path} fill="none" stroke={color} strokeWidth="3" strokeLinejoin="round" />
        {coords.map((c, i) => <circle key={i} cx={c[0]} cy={c[1]} r="4" fill={color}><title>{points[i].label}: {points[i].value}</title></circle>)}
        {points.map((p, i) => (i % Math.ceil(points.length / 7 || 1) === 0) && (
          <text key={'t' + i} x={coords[i][0]} y={h - 6} fill="#A0A6B2" fontSize="11" textAnchor="middle">{p.label}</text>
        ))}
      </svg>
    </div>
  );
}

export function BarList({ title, rows }: { title: string; rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div><h3 style={{ marginBottom: 12 }}>{title}</h3>
      {rows.length ? rows.map((r) => (
        <div className="bar-row" key={r.label}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
          <span className="bar-track"><span className="bar-fill" style={{ display: 'block', width: `${(r.value / max) * 100}%` }} /></span>
          <strong>{r.value}</strong>
        </div>
      )) : <p style={{ color: '#A0A6B2' }}>No recorded data yet.</p>}
    </div>
  );
}

export function download(name: string, content: string, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; a.click();
  URL.revokeObjectURL(a.href);
}
export const badge = (status: string) => (
  <span className={'a-badge ' + (status === 'published' || status === 'active' || status === 'confirmed' ? 'green'
    : status === 'draft' || status === 'pending' || status === 'unchecked' || status === 'new' ? 'amber'
    : status === 'unsubscribed' || status === 'disabled' || status === 'inactive' ? 'red' : '')}>{status}</span>
);

/* In-app confirmation modal (replaces native window.confirm, which some
   browsers/automation auto-cancel). Same dark SaaS style as the admin. */
export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
}
const ConfirmContext = createContext<((opts: ConfirmOptions) => void) | null>(null);

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm must be used inside <ConfirmProvider>');
  return confirm;
}

export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<ConfirmOptions | null>(null);
  const ask = useCallback((opts: ConfirmOptions) => setPending(opts), []);
  const close = useCallback(() => setPending(null), []);
  useEffect(() => {
    if (!pending) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pending, close]);
  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {pending && (
        <div className="a-modal-overlay" onClick={close}>
          <div className="a-modal" role="dialog" aria-modal="true" aria-labelledby="a-modal-title"
            onClick={(e) => e.stopPropagation()}>
            <h2 id="a-modal-title">{pending.title}</h2>
            <p>{pending.message}</p>
            <div className="a-row" style={{ justifyContent: 'flex-end', marginTop: 22 }}>
              <button className="a-btn dark" onClick={close} autoFocus>Cancel</button>
              <button className="a-btn danger" onClick={() => { const fn = pending.onConfirm; close(); fn(); }}>
                {pending.confirmLabel || 'Delete permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

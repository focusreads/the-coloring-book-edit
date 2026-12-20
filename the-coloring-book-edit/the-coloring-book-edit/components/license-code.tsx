'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

/**
 * Commercial License — buyer unlock-code storage + code box
 * (2026-12-19). The code lives only on the buyer's device
 * (localStorage 'cbe-license'); the server re-validates it on every
 * download authorization, certificate and pack request, so a stored
 * code is a convenience, never proof by itself.
 */

export interface StoredLicense {
  code: string;
  licenseId: string;
  buyerName: string;
  buyerEmail: string;
}

const STORAGE_KEY = 'cbe-license';

export function getStoredLicense(): StoredLicense | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredLicense>;
    if (!parsed || typeof parsed.code !== 'string' || !parsed.code.trim()) return null;
    return {
      code: parsed.code,
      licenseId: typeof parsed.licenseId === 'string' ? parsed.licenseId : '',
      buyerName: typeof parsed.buyerName === 'string' ? parsed.buyerName : '',
      buyerEmail: typeof parsed.buyerEmail === 'string' ? parsed.buyerEmail : '',
    };
  } catch {
    return null;
  }
}

export function setStoredLicense(value: StoredLicense): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch { /* storage unavailable: the buyer can re-enter the code */ }
}

export function clearStoredLicense(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch { /* ignore */ }
}

/** Friendly text for the API's machine error codes. */
export function licenseErrorText(code: string | undefined, fallback: string): string {
  switch (code) {
    case 'invalid_email': return 'Please enter a valid email address.';
    case 'invalid_name': return 'That name is too long — please shorten it.';
    case 'invalid_txn': return 'Please enter the transaction ID from your payment (3–80 characters).';
    case 'invalid_code':
    case 'missing_code': return 'That unlock code was not accepted. Please check the code and try again.';
    case 'revoked': return 'That unlock code has been revoked. Please contact us if you believe this is a mistake.';
    case 'not_found':
    case 'unknown_reference': return 'We could not find that order. Please check the reference and email.';
    case 'method_unavailable': return 'That payment method is not available right now. Please try the other method or check back soon.';
    case 'license_disabled': return 'Commercial licensing is not available right now.';
    case 'order_closed': return 'This order is closed and can no longer be paid. Please start a new order.';
    case 'wrong_method': return 'This order was created for a different payment method.';
    case 'rate_limited': return 'Too many attempts just now — please wait a few minutes and try again.';
    case 'forbidden': return 'The request was refused. Please reload the page and try again.';
    case 'backend_unavailable': return 'Licensing is temporarily unavailable. Please try again in a few minutes.';
    default: return fallback;
  }
}

/** Display form XXXX-XXXX-XXXX from any typed variant. */
export function formatLicenseCode(raw: string): string {
  const normalized = (raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return normalized.replace(/(.{4})(?=.)/g, '$1-');
}

interface ValidateResponse {
  valid?: boolean;
  licenseId?: string;
  buyerName?: string;
  buyerEmail?: string;
  issuedAt?: string;
  error?: string;
}

export function LicenseCodeBox() {
  const [stored, setStored] = useState<StoredLicense | null>(null);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => { setStored(getStoredLicense()); }, []);

  const apply = async () => {
    const code = formatLicenseCode(input);
    if (code.replace(/-/g, '').length !== 12) {
      setError('Please enter the 12-character unlock code from your order (for example ABCD-EFGH-JKMN).');
      return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      const res = await fetch('/api/license/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = (await res.json().catch(() => ({}))) as ValidateResponse;
      if (res.ok && data.valid) {
        const value: StoredLicense = {
          code,
          licenseId: data.licenseId || '',
          buyerName: data.buyerName || '',
          buyerEmail: data.buyerEmail || '',
        };
        setStoredLicense(value);
        setStored(value);
        setInput('');
        setMessage('License applied. Your game downloads are now watermark-free on this device.');
      } else {
        setError(licenseErrorText(data.error, 'That code was not accepted. Please check the code and try again.'));
      }
    } catch {
      setError('We could not check the code just now. Please try again in a moment.');
    } finally {
      setBusy(false);
    }
  };

  const remove = () => {
    clearStoredLicense();
    setStored(null);
    setMessage('Code removed from this device. Your license itself stays valid — re-enter the code any time.');
    setError('');
  };

  return (
    <div className="license-codebox">
      <h3>Already have a license?</h3>
      <p data-testid="license-state" role="status">
        {stored
          ? `Licensed${stored.licenseId ? ` · ${stored.licenseId}` : ''}${stored.buyerName ? ` · ${stored.buyerName}` : ''}`
          : 'Not licensed on this device yet'}
      </p>
      {stored ? (
        <>
          <p>
            Your downloads on this device are watermark-free. Keep your unlock code
            {' '}<strong className="license-code-inline">{stored.code}</strong>{' '}
            somewhere safe — you will need it on a new device.
          </p>
          <div className="license-codebox-actions">
            <a className="btn gold small" data-testid="license-cert-download"
              href={`/api/license/certificate?code=${encodeURIComponent(stored.code)}`} download>
              Download certificate (PDF)
            </a>
            <a className="btn small" data-testid="license-pack-download"
              href={`/api/license/licensed-pack?code=${encodeURIComponent(stored.code)}`} download>
              Download licensed pack (PDF)
            </a>
            <button type="button" className="btn ghost small" data-testid="license-code-remove" onClick={remove}>
              Remove code
            </button>
          </div>
        </>
      ) : (
        <>
          <p>Enter the unlock code from your order to remove the free-use watermark and download your certificate and licensed pack.</p>
          <div className="license-codebox-row">
            <label className="license-field">
              <span>Unlock code</span>
              <input data-testid="license-code-input" value={input} placeholder="XXXX-XXXX-XXXX"
                autoComplete="off" autoCapitalize="characters" spellCheck={false}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') apply(); }} />
            </label>
            <button type="button" className="btn small" data-testid="license-code-apply" onClick={apply} disabled={busy}>
              {busy ? 'Checking…' : 'Apply code'}
            </button>
          </div>
        </>
      )}
      {message && <p className="notice" role="status">{message}</p>}
      {error && <p className="license-error" role="alert" data-testid="license-code-error">{error}</p>}
    </div>
  );
}

/**
 * Small Commercial License call-to-action card, shared by the game
 * parent shelf and printable articles. Rendered only when the
 * license feature is enabled.
 */
export function LicenseCta({ testId, text }: { testId: string; text?: string }) {
  return (
    <div className="license-cta" data-testid={testId}>
      <h3>Commercial License</h3>
      <p>{text || 'Use these designs in products you sell — coloring books, worksheets, classroom packs and more. One payment, no expiry, watermark-free downloads.'}</p>
      <Link className="btn gold small" href="/license">Get the Commercial License</Link>
    </div>
  );
}

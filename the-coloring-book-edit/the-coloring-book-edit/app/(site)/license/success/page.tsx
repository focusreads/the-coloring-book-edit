'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { LicenseCodeBox, formatLicenseCode, licenseErrorText, setStoredLicense } from '@/components/license-code';

/**
 * Commercial License success page (2026-12-19). Skrill returns the
 * buyer here with ?ref=REFERENCE; the signed status callback may
 * land a few seconds later, so this page polls the order status
 * every 3 seconds (up to 2 minutes) until the unlock code appears,
 * then stores it on the device and offers the certificate and
 * licensed pack downloads.
 */

interface StatusResponse {
  ok?: boolean;
  status?: string;
  method?: string;
  licenseId?: string;
  code?: string;
  issuedAt?: string;
  error?: string;
}

const POLL_MS = 3000;
const MAX_POLLS = 40; // ~2 minutes

function SuccessInner() {
  const params = useSearchParams();
  const reference = params.get('ref') || '';
  const [email, setEmail] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [code, setCode] = useState('');
  const [polling, setPolling] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [error, setError] = useState('');
  const pollsRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem('cbe-license-email') || '';
      if (saved) { setEmail(saved); setEmailInput(saved); }
    } catch { /* ignore */ }
  }, []);

  const finishWithCode = useCallback(async (found: string, licenseId: string, buyerEmail: string) => {
    const formatted = formatLicenseCode(found);
    let buyerName = '';
    let resolvedLicenseId = licenseId;
    try {
      const res = await fetch('/api/license/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: formatted }),
      });
      const data = (await res.json().catch(() => ({}))) as { valid?: boolean; licenseId?: string; buyerName?: string; buyerEmail?: string };
      if (data.valid) {
        buyerName = data.buyerName || '';
        resolvedLicenseId = data.licenseId || resolvedLicenseId;
        buyerEmail = data.buyerEmail || buyerEmail;
      }
    } catch { /* the code still stores; downloads re-validate server-side */ }
    setStoredLicense({ code: formatted, licenseId: resolvedLicenseId, buyerName, buyerEmail });
    setCode(formatted);
    setPolling(false);
  }, []);

  const poll = useCallback(async (buyerEmail: string) => {
    if (!reference || !buyerEmail) return;
    setPolling(true); setError('');
    try {
      const res = await fetch(`/api/license/order-status?ref=${encodeURIComponent(reference)}&email=${encodeURIComponent(buyerEmail)}`);
      const data = (await res.json().catch(() => ({}))) as StatusResponse;
      if (res.ok && data.ok) {
        setStatus(data);
        if (data.code) {
          await finishWithCode(data.code, data.licenseId || '', buyerEmail);
          return;
        }
        if (data.status === 'rejected' || data.status === 'refunded' || data.status === 'expired') {
          setPolling(false);
          return;
        }
      } else if (pollsRef.current === 0) {
        setError(licenseErrorText(data.error, 'We could not find that order. Please check the reference and email.'));
        setPolling(false);
        return;
      }
    } catch {
      if (pollsRef.current === 0) {
        setError('Order status could not be loaded just now. Please try again.');
        setPolling(false);
        return;
      }
    }
    pollsRef.current += 1;
    if (pollsRef.current >= MAX_POLLS) {
      setPolling(false);
      setTimedOut(true);
      return;
    }
    timerRef.current = setTimeout(() => { void poll(buyerEmail); }, POLL_MS);
  }, [reference, finishWithCode]);

  useEffect(() => {
    if (reference && email) {
      pollsRef.current = 0;
      void poll(email);
    }
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [reference, email, poll]);

  const checkAgain = () => {
    const buyerEmail = emailInput.trim();
    if (!buyerEmail) { setError('Please enter the email you ordered with.'); return; }
    setEmail(buyerEmail);
    setTimedOut(false);
    pollsRef.current = 0;
    void poll(buyerEmail);
  };

  const terminal = status && (status.status === 'rejected' || status.status === 'refunded' || status.status === 'expired');

  return (
    <div className="narrow">
      <div className="license-success" style={{ padding: '32px 0 64px' }}>
        <p className="eyebrow">Commercial License</p>
        <h1>{code ? 'Your license is ready' : 'Thank you for your order'}</h1>

        {!reference && (
          <>
            <p>This page shows your unlock code after payment. If you just paid, please use the link from your payment confirmation, or check your order on the license page.</p>
            <p><Link className="btn" href="/license">Go to the license page</Link></p>
          </>
        )}

        {reference && !code && !terminal && (
          <div data-testid="license-success-waiting" role="status">
            <p>
              {polling
                ? 'Waiting for payment confirmation… this usually takes a few seconds.'
                : timedOut
                  ? 'Your payment is still being confirmed. Skrill confirmations can occasionally take a little longer.'
                  : 'Enter the email you ordered with and we will check your order.'}
            </p>
            <p>
              Paid with Payoneer? Those payments are verified manually — your code appears
              here and in the order checker on the license page once approved.
            </p>
            <div className="license-fields">
              <label className="license-field">
                <span>Email address</span>
                <input data-testid="license-success-email" type="email" value={emailInput}
                  placeholder="you@example.com" autoComplete="email"
                  onChange={(e) => setEmailInput(e.target.value)} />
              </label>
            </div>
            <button type="button" className="btn" data-testid="license-success-check" onClick={checkAgain}>
              {timedOut ? 'Check again' : 'Check my order'}
            </button>
            {status?.status && <p className="license-note">Current status: {status.status}</p>}
          </div>
        )}

        {reference && terminal && !code && (
          <div role="status">
            <p>
              This order is marked <strong>{status?.status}</strong>, so no unlock code was issued.
              If you believe this is a mistake, please contact us with your reference{' '}
              <strong>{reference}</strong>.
            </p>
            <p><Link className="btn ghost" href="/license">Back to the license page</Link></p>
          </div>
        )}

        {error && <p className="license-error" role="alert">{error}</p>}

        {code && (
          <div role="status">
            <p>Payment confirmed — welcome aboard! Your unlock code is:</p>
            <p className="license-code-display" data-testid="license-success-code">{code}</p>
            <p>
              The code is saved on this device, so your coloring game downloads are now
              watermark-free. Keep the code somewhere safe — you will need it on a new
              device. Download your certificate and licensed pack below.
            </p>
            <LicenseCodeBox />
            <p style={{ marginTop: 18 }}>
              <Link href="/play">Try a watermark-free download in the coloring game</Link>
              {' · '}
              <Link href="/license">License page</Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function LicenseSuccessPage() {
  return (
    <Suspense fallback={<div className="narrow"><p style={{ padding: '32px 0' }}>Loading your order…</p></div>}>
      <SuccessInner />
    </Suspense>
  );
}

'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LicenseCodeBox, licenseErrorText } from '@/components/license-code';
import type { LicensePublicSettings } from '@/lib/license-settings.server';

/**
 * Commercial License sales page (2026-12-19). One-time license to
 * use our coloring page designs in products the buyer sells.
 * Payment rails: Skrill Quick Checkout (instant code after the
 * signed status callback) and Payoneer (buyer sends payment with
 * the order reference, submits the transaction ID, and the owner
 * approves in Admin). A payment method is offered only while its
 * merchant email is set in Admin → Commercial License.
 */

interface OrderResponse {
  ok?: boolean;
  reference?: string;
  amount?: number;
  currency?: string;
  testMode?: boolean;
  skrill?: { action: string; fields: Record<string, string> };
  error?: string;
}

interface StatusResponse {
  ok?: boolean;
  status?: string;
  method?: string;
  amount?: number;
  currency?: string;
  licenseId?: string;
  code?: string;
  issuedAt?: string;
  error?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function priceLabel(settings: LicensePublicSettings): string {
  const price = Number(settings.priceUsd ?? 50);
  const amount = Number.isInteger(price) ? String(price) : price.toFixed(2);
  return (settings.currency || 'USD') === 'USD' ? `$${amount}` : `${amount} ${settings.currency}`;
}

const STATUS_TEXT: Record<string, string> = {
  pending: 'Waiting for payment. If you already paid, give it a minute and check again.',
  claim_submitted: 'Payment claim received. We verify Payoneer payments manually — your unlock code will appear here once approved.',
  paid: 'Payment confirmed. Your license is active.',
  approved: 'Approved. Your license is active.',
  rejected: 'This order was not approved. If you paid, please contact us with your reference.',
  expired: 'This order has expired. Please start a new order.',
  refunded: 'This order was refunded, so the license has ended.',
};

/** Render the Admin-editable terms text: blank-line paragraphs, • bullets. */
function TermsText({ text }: { text: string }) {
  const paragraphs = text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
    .filter((p, i) => !(i === 0 && /^Commercial License\s*—/.test(p)));
  return (
    <div className="license-terms">
      {paragraphs.map((para, i) => {
        const lines = para.split('\n').map((l) => l.trim()).filter(Boolean);
        const bullets = lines.filter((l) => l.startsWith('•'));
        const plain = lines.filter((l) => !l.startsWith('•'));
        return (
          <div key={i}>
            {plain.map((l, j) => <p key={j}>{l}</p>)}
            {bullets.length > 0 && (
              <ul>{bullets.map((l, j) => <li key={j}>{l.replace(/^•\s*/, '')}</li>)}</ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function LicensePage({ settings, cancelled }: { settings: LicensePublicSettings; cancelled?: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [reference, setReference] = useState('');
  const [orderMethod, setOrderMethod] = useState<'skrill' | 'payoneer' | ''>('');
  const [skrill, setSkrill] = useState<OrderResponse['skrill']>(undefined);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const [payoneerTxn, setPayoneerTxn] = useState('');
  const [payoneerMsg, setPayoneerMsg] = useState('');
  const [payoneerError, setPayoneerError] = useState('');
  const [statusRef, setStatusRef] = useState('');
  const [statusEmail, setStatusEmail] = useState('');
  const [statusResult, setStatusResult] = useState<StatusResponse | null>(null);
  const [statusError, setStatusError] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  const skrillAvailable = Boolean(settings.skrillEmail);
  const payoneerAvailable = Boolean(settings.payoneerEmail);
  const methodsAvailable = skrillAvailable || payoneerAvailable;
  const price = priceLabel(settings);

  if (!settings.enabled) {
    return (
      <div className="license-unavailable" data-testid="license-unavailable">
        <h1>Commercial License</h1>
        <p>Commercial licensing is not available right now. Please check back soon — meanwhile, enjoy our free coloring game and printable pages.</p>
        <p><Link className="btn" href="/">Back to the homepage</Link></p>
      </div>
    );
  }

  const createOrder = async (method: 'skrill' | 'payoneer'): Promise<OrderResponse | null> => {
    const res = await fetch('/api/license/order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email.trim(), name: name.trim(), method }),
    });
    const data = (await res.json().catch(() => ({}))) as OrderResponse;
    if (!res.ok || !data.ok || !data.reference) {
      setFormError(licenseErrorText(data.error, 'We could not create your order just now. Please try again.'));
      return null;
    }
    try { sessionStorage.setItem('cbe-license-email', email.trim()); } catch { /* ignore */ }
    return data;
  };

  const getReference = async () => {
    setFormError('');
    if (!EMAIL_RE.test(email.trim())) {
      setFormError('Please enter a valid email address — your unlock code is tied to it.');
      return;
    }
    if (!methodsAvailable) return; // the unavailable note below explains
    setBusy(true);
    try {
      // The reference is shown for Payoneer (the buyer includes it in
      // the payment note), so the first order uses Payoneer when it
      // is available; Skrill creates its own order at pay time.
      const method: 'skrill' | 'payoneer' = payoneerAvailable ? 'payoneer' : 'skrill';
      const data = await createOrder(method);
      if (!data) return;
      setReference(data.reference || '');
      setOrderMethod(method);
      setSkrill(data.skrill);
      setStatusRef(data.reference || '');
      setStatusEmail(email.trim());
    } catch {
      setFormError('We could not create your order just now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const paySkrill = async () => {
    setFormError(''); setBusy(true);
    try {
      let fields = skrill;
      let ref = reference;
      if (orderMethod !== 'skrill' || !fields) {
        const data = await createOrder('skrill');
        if (!data) return;
        fields = data.skrill;
        ref = data.reference || '';
        setReference(ref);
        setOrderMethod('skrill');
        setSkrill(fields);
        setStatusRef(ref);
      }
      if (settings.testMode) {
        // Test mode: simulate Skrill's signed status callback, then
        // land on the success page exactly like a real return.
        await fetch('/api/license/test-admin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'mockSkrillCallback', reference: ref, status: '2' }),
        }).catch(() => null);
        router.push(`/license/success?ref=${encodeURIComponent(ref)}`);
        return;
      }
      if (!fields) {
        setFormError('Skrill checkout could not be prepared. Please try again.');
        return;
      }
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = fields.action || 'https://pay.skrill.com';
      for (const [k, v] of Object.entries(fields.fields || {})) {
        const input = document.createElement('input');
        input.type = 'hidden'; input.name = k; input.value = v;
        form.appendChild(input);
      }
      document.body.appendChild(form);
      form.submit();
    } catch {
      setFormError('Skrill checkout could not be started. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const submitPayoneer = async () => {
    setPayoneerMsg(''); setPayoneerError('');
    if (payoneerTxn.trim().length < 3) {
      setPayoneerError('Please enter the Payoneer transaction ID from your payment.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/license/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference, email: email.trim(), txnId: payoneerTxn.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && data.ok) {
        setPayoneerMsg('Thank you — your payment claim is submitted. We verify Payoneer payments manually; your unlock code will appear in the order status checker below once approved.');
        setStatusRef(reference);
        setStatusEmail(email.trim());
      } else {
        setPayoneerError(licenseErrorText(data.error, 'Your claim could not be submitted. Please check the transaction ID and try again.'));
      }
    } catch {
      setPayoneerError('Your claim could not be submitted just now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const checkStatus = async () => {
    setStatusError(''); setStatusResult(null);
    if (!statusRef.trim() || !EMAIL_RE.test(statusEmail.trim())) {
      setStatusError('Please enter your order reference and the email you ordered with.');
      return;
    }
    setStatusBusy(true);
    try {
      const res = await fetch(`/api/license/order-status?ref=${encodeURIComponent(statusRef.trim())}&email=${encodeURIComponent(statusEmail.trim())}`);
      const data = (await res.json().catch(() => ({}))) as StatusResponse;
      if (res.ok && data.ok) setStatusResult(data);
      else setStatusError(licenseErrorText(data.error, 'We could not find that order. Please check the reference and email.'));
    } catch {
      setStatusError('Order status could not be loaded just now. Please try again.');
    } finally {
      setStatusBusy(false);
    }
  };

  return (
    <div className="license-page">
      {settings.testMode && (
        <p className="license-test-banner" data-testid="license-test-banner" role="status">
          Test mode — no real payment is taken.
        </p>
      )}
      {cancelled && (
        <p className="license-cancelled" data-testid="license-cancelled" role="status">
          Your payment was cancelled and no charge was made. You can start again below whenever you are ready.
        </p>
      )}

      <section className="license-hero">
        <p className="eyebrow">For sellers, teachers &amp; creators</p>
        <h1>Commercial License</h1>
        <p className="license-lede">
          Use our coloring page designs in products you sell — coloring books, printable
          packs, worksheets, classroom materials and merchandise.
        </p>
        <p className="license-price" data-testid="license-price">
          {price} <span>one-time · never expires</span>
        </p>
        <ul className="license-gets">
          <li>Use all our coloring page designs in products and projects you sell</li>
          <li>Licensed pack PDF with every design, print-ready</li>
          <li>License certificate PDF with your license ID</li>
          <li>Unlock code removes the free-use watermark from game downloads</li>
          <li>Color, resize and combine the designs with your own work</li>
        </ul>
      </section>

      <section className="license-card license-purpose">
        <h2>Step 1 — Your details</h2>
        <p>Your unlock code is tied to your email. We never share it.</p>
        <div className="license-fields">
          <label className="license-field">
            <span>Email address</span>
            <input data-testid="license-email" type="email" value={email} placeholder="you@example.com"
              autoComplete="email" onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="license-field">
            <span>Your name or business name</span>
            <input data-testid="license-name" type="text" value={name} placeholder="Shown on your certificate"
              autoComplete="name" onChange={(e) => setName(e.target.value)} />
          </label>
        </div>
        <button type="button" className="btn" data-testid="license-get-reference" onClick={getReference} disabled={busy}>
          {busy ? 'Please wait…' : 'Get payment reference'}
        </button>
        {formError && <p className="license-error" role="alert" data-testid="license-form-error">{formError}</p>}
        {!methodsAvailable && (
          <p className="license-note" data-testid="license-methods-unavailable" role="status">
            Payment methods are being set up right now. Please check back soon — or contact us through the website and we will help you directly.
          </p>
        )}

        {reference && (
          <div className="license-methods">
            <h2>Step 2 — Pay {price}</h2>
            <p>
              Your payment reference is{' '}
              <strong className="license-reference" data-testid="license-reference">{reference}</strong>
              {' '}— keep it safe; you need it to check your order.
            </p>

            {skrillAvailable && (
              <div className="license-method" data-testid="license-skrill">
                <h3>Pay with Skrill</h3>
                <p>Instant checkout by card or Skrill balance. Your unlock code appears as soon as Skrill confirms the payment.</p>
                <button type="button" className="btn gold" data-testid="license-skrill-pay" onClick={paySkrill} disabled={busy}>
                  {busy ? 'Please wait…' : `Pay with Skrill — ${price}`}
                </button>
              </div>
            )}

            {payoneerAvailable && (
              <div className="license-method" data-testid="license-payoneer">
                <h3>Pay with Payoneer</h3>
                <p>
                  Send {price} to <strong>{settings.payoneerEmail}</strong> and include your
                  reference <strong>{reference}</strong> in the payment note. Then enter the
                  Payoneer transaction ID here — we verify it and approve your license.
                </p>
                <div className="license-fields">
                  <label className="license-field">
                    <span>Payoneer transaction ID</span>
                    <input data-testid="license-payoneer-txn" type="text" value={payoneerTxn}
                      placeholder="Transaction ID from your Payoneer payment" autoComplete="off"
                      onChange={(e) => setPayoneerTxn(e.target.value)} />
                  </label>
                </div>
                <button type="button" className="btn" data-testid="license-payoneer-submit" onClick={submitPayoneer} disabled={busy}>
                  {busy ? 'Please wait…' : 'Submit payment claim'}
                </button>
                {payoneerMsg && <p className="notice" role="status" data-testid="license-payoneer-result">{payoneerMsg}</p>}
                {payoneerError && <p className="license-error" role="alert" data-testid="license-payoneer-error">{payoneerError}</p>}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="license-card">
        <h2>Check your order</h2>
        <p>Already ordered? Enter your reference and email to see your status — and your unlock code once approved.</p>
        <div className="license-fields">
          <label className="license-field">
            <span>Order reference</span>
            <input data-testid="license-status-ref" type="text" value={statusRef}
              placeholder="CBE-LIC-…" autoComplete="off" onChange={(e) => setStatusRef(e.target.value)} />
          </label>
          <label className="license-field">
            <span>Email address</span>
            <input data-testid="license-status-email" type="email" value={statusEmail}
              placeholder="you@example.com" autoComplete="email" onChange={(e) => setStatusEmail(e.target.value)} />
          </label>
        </div>
        <button type="button" className="btn ghost" data-testid="license-status-check" onClick={checkStatus} disabled={statusBusy}>
          {statusBusy ? 'Checking…' : 'Check status'}
        </button>
        {statusError && <p className="license-error" role="alert">{statusError}</p>}
        {statusResult && (
          <div className="license-status-result" data-testid="license-status-result" role="status">
            <p><strong>Status:</strong> {statusResult.status}</p>
            <p>{STATUS_TEXT[statusResult.status || ''] || ''}</p>
            {statusResult.code && (
              <>
                <p>Your unlock code:</p>
                <p className="license-code-display" data-testid="license-status-code">{statusResult.code}</p>
                <p>Enter it in the unlock box below to activate watermark-free downloads and get your certificate and licensed pack.</p>
              </>
            )}
          </div>
        )}
      </section>

      <section className="license-card">
        <LicenseCodeBox />
      </section>

      <section className="license-card">
        <h2>License terms</h2>
        <TermsText text={settings.termsText || ''} />
      </section>

      <section className="license-card license-faq">
        <h2>Questions</h2>
        <h3>Is this a one-time payment?</h3>
        <p>Yes. You pay once and the license does not expire. One license covers one buyer — a person or a business.</p>
        <h3>What can I sell?</h3>
        <p>Finished products that use the designs: printed coloring books, worksheet and activity packs, classroom materials, merchandise, and digital products such as printable packs and e-books.</p>
        <h3>Can I resell the design files themselves?</h3>
        <p>No. The raw coloring pages cannot be sold, shared or given away as a standalone product or free download, and the designs cannot be claimed as your own artwork or registered as a trademark or logo.</p>
        <h3>How do I get my unlock code?</h3>
        <p>Skrill payments confirm automatically and your code appears on the success page. Payoneer payments are verified by us — check your order above with your reference and email, and your code appears there once approved.</p>
        <h3>What does the unlock code do?</h3>
        <p>It removes the free-use watermark from coloring game downloads on your device and unlocks your certificate and licensed pack PDF downloads.</p>
      </section>
    </div>
  );
}

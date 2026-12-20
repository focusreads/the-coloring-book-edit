'use client';
import { useRef, useState } from 'react';
import { FREE_PACK_PATH, isValidSubscribeEmail } from '@/lib/subscribe/core';

/**
 * Email subscription form (2026-12-19, sir's order): readers join
 * the weekly free-coloring-pages email and get the printable pack
 * right away. Two placements share this component:
 *  - variant "box": printable hub + end of blog articles (cta-box).
 *  - variant "compact": footer column.
 * Spam posture follows the contact form: honeypot + minimum fill
 * time give bots the same thank-you a human sees while nothing is
 * saved; the server repeats the checks in /api/subscribe and the
 * subscribe_email RPC. No popup, no interstitial, honest copy.
 */
export function SubscribeForm({ source, variant = 'box' }: {
  source: 'printable-hub' | 'article' | 'footer' | 'home';
  variant?: 'box' | 'compact';
}) {
  const [email, setEmail] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'done' | 'error'>('idle');
  const [msg, setMsg] = useState('');
  const sendingRef = useRef(false);
  const mountedAt = useRef(Date.now());
  const emailId = `subscribe-email-${source}`;
  const hpId = `subscribe-hp-${source}`;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingRef.current || state === 'done') return;
    if (!isValidSubscribeEmail(email)) {
      setState('error');
      setMsg('Please enter a valid email address.');
      return;
    }
    // Automated fillers get the human thank-you; nothing is saved.
    if (honeypot.trim() !== '' || Date.now() - mountedAt.current < 2000) {
      setState('done');
      return;
    }
    sendingRef.current = true;
    setState('sending');
    setMsg('');
    try {
      const res = await fetch('/api/subscribe', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), source, website_hp: honeypot }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        setState('done');
      } else if (data?.error === 'invalid_email') {
        setState('error');
        setMsg('Please enter a valid email address.');
      } else if (data?.error === 'rate_limited') {
        setState('error');
        setMsg('Too many tries just now — please wait a minute and try again.');
      } else {
        setState('error');
        setMsg('Sorry — subscribing did not work right now. Please try again shortly.');
      }
    } catch {
      setState('error');
      setMsg('Sorry — subscribing did not work right now. Please try again shortly.');
    } finally {
      sendingRef.current = false;
    }
  };

  const thanks = (
    <div className="subscribe-thanks" role="status">
      <p style={{ margin: '0 0 12px' }}><strong>Thank you — you are in!</strong> Your free pack is ready:</p>
      <a className="btn gold" href={FREE_PACK_PATH} download>Download the Free Coloring Pages Pack (PDF)</a>
      <p className="subscribe-privacy">One email a week with new free pages. Unsubscribe anytime.</p>
    </div>
  );

  const form = (
    <form className="subscribe-form" onSubmit={submit} noValidate>
      <label htmlFor={emailId}>Email address</label>
      <div className="subscribe-row">
        <input id={emailId} type="email" name="email" autoComplete="email" maxLength={254}
          placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)}
          required aria-required="true" />
        <button className="btn gold" type="submit" disabled={state === 'sending'}>
          {state === 'sending' ? 'Joining…' : 'Get Free Pages'}
        </button>
      </div>
      {/* Honeypot: invisible to humans, unfocusable, hidden from
          screen readers and autofill. Only automated fillers use it. */}
      <div className="hp-field" aria-hidden="true">
        <label htmlFor={hpId}>Leave this field empty</label>
        <input id={hpId} name="website_hp" type="text" tabIndex={-1} autoComplete="off"
          value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
      </div>
      <p className="subscribe-privacy">One email a week. Unsubscribe anytime. We never share your address.</p>
      {state === 'error' && <p className="notice" role="alert">{msg}</p>}
    </form>
  );

  if (variant === 'compact') {
    return (
      <div className="subscribe-compact">
        <h3>Free Coloring Pages Weekly</h3>
        <p>Join the email list and get our free 10-page printable pack today.</p>
        {state === 'done' ? thanks : form}
      </div>
    );
  }
  return (
    <div className="cta-box subscribe-box" data-testid={`subscribe-${source}`}>
      <h2>Get Free Coloring Pages Every Week</h2>
      <p style={{ margin: '0 auto 18px', maxWidth: 560 }}>
        Join our email list and download a free pack of 10 printable coloring pages right now —
        capybaras, animals and garden flowers, ready to print on US Letter.
      </p>
      {state === 'done' ? thanks : form}
    </div>
  );
}

'use client';
import { useRef, useState } from 'react';
import { uid } from '@/lib/types';
import { useDB } from '@/lib/store';
import { supabaseConfigured } from '@/lib/supabase';
import { insertFeedback } from '@/lib/data';

export default function ContactForm() {
  const [, update] = useDB();
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [msg, setMsg] = useState('');
  const [sending, setSending] = useState(false);
  // Improvement 06 (2026-12-13): synchronous guard so a double-click or
  // Enter-key repeat can never fire two inserts before React re-renders.
  const sendingRef = useRef(false);
  // Minimum-fill-time: when the form mounted. A human cannot read and
  // complete name + email + a 10+ character message in under 3 seconds.
  const mountedAt = useRef(Date.now());
  const [honeypot, setHoneypot] = useState('');
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sendingRef.current) return;
    if (form.name.trim().length < 2) { setMsg('Please tell us your name.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { setMsg('Please enter a valid email address.'); return; }
    if (form.message.trim().length < 10) { setMsg('Please write a slightly longer message (at least 10 characters).'); return; }
    // Spam protection (honeypot + minimum-fill-time): bots get the same
    // success message a human sees, but nothing is saved — no database
    // row, and no hint about why.
    const looksAutomated = honeypot.trim() !== '' || Date.now() - mountedAt.current < 3000;
    if (looksAutomated) {
      setMsg('Thank you — your message has been received. We read every message and reply by email when a reply is needed.');
      setForm({ name: '', email: '', subject: '', message: '' });
      return;
    }
    sendingRef.current = true;
    setSending(true);
    try {
      if (supabaseConfigured) {
        const ok = await insertFeedback(form);
        if (!ok) { setMsg('Sorry — your message could not be saved right now. Please try again shortly.'); return; }
      } else {
        update((db) => ({
          ...db,
          feedback: [{ id: uid(), ...form, date: new Date().toISOString().slice(0, 10), status: 'new' as const, kind: 'contact' }, ...db.feedback],
          activity: [{ id: uid(), text: `New contact message from ${form.name}`, date: new Date().toISOString() }, ...db.activity],
        }));
      }
      setMsg('Thank you — your message has been received. We read every message and reply by email when a reply is needed.');
      setForm({ name: '', email: '', subject: '', message: '' });
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };
  return (
    <form className="form-card" onSubmit={submit}>
      <label htmlFor="cname">Your name (required)</label>
      <input id="cname" maxLength={100} value={form.name} onChange={set('name')} required aria-required="true" />
      <label htmlFor="cemail">Email (required)</label>
      <input id="cemail" type="email" maxLength={254} value={form.email} onChange={set('email')} required aria-required="true" />
      <label htmlFor="csubject">Subject (optional)</label>
      <input id="csubject" maxLength={200} value={form.subject} onChange={set('subject')} placeholder="Book suggestion, correction, partnership…" />
      <label htmlFor="cmessage">Message (required)</label>
      <textarea id="cmessage" rows={6} maxLength={5000} value={form.message} onChange={set('message')} required aria-required="true" />
      {/* Honeypot: invisible to humans, unfocusable, hidden from screen
          readers and autofill. Only automated form-fillers complete it. */}
      <div className="hp-field" aria-hidden="true">
        <label htmlFor="cwebsite">Leave this field empty</label>
        <input id="cwebsite" name="company_website_hp" type="text" tabIndex={-1} autoComplete="off"
          value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
      </div>
      <p style={{ marginTop: 20 }}><button className="btn" type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send Message'}</button></p>
      {msg && <p className="notice" role="status">{msg}</p>}
    </form>
  );
}

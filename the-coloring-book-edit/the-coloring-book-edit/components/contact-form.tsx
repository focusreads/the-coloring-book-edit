'use client';
import { useState } from 'react';
import { uid } from '@/lib/types';
import { useDB } from '@/lib/store';
import { supabaseConfigured } from '@/lib/supabase';
import { insertFeedback } from '@/lib/data';

export default function ContactForm() {
  const [, update] = useDB();
  const [form, setForm] = useState({ name: '', email: '', subject: '', message: '' });
  const [msg, setMsg] = useState('');
  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm({ ...form, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) { setMsg('Please tell us your name.'); return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) { setMsg('Please enter a valid email address.'); return; }
    if (form.message.trim().length < 10) { setMsg('Please write a slightly longer message (at least 10 characters).'); return; }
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
    setMsg('Thank you — your message has been saved and will appear in the admin Comments & Feedback section. In production it will also be emailed once the owner configures email settings.');
    setForm({ name: '', email: '', subject: '', message: '' });
  };
  return (
    <form className="form-card" onSubmit={submit}>
      <label htmlFor="cname">Your name</label>
      <input id="cname" maxLength={100} value={form.name} onChange={set('name')} required />
      <label htmlFor="cemail">Email</label>
      <input id="cemail" type="email" maxLength={254} value={form.email} onChange={set('email')} required />
      <label htmlFor="csubject">Subject</label>
      <input id="csubject" maxLength={200} value={form.subject} onChange={set('subject')} placeholder="Book suggestion, correction, partnership…" />
      <label htmlFor="cmessage">Message</label>
      <textarea id="cmessage" rows={6} maxLength={5000} value={form.message} onChange={set('message')} required />
      <p style={{ marginTop: 20 }}><button className="btn" type="submit">Send Message</button></p>
      {msg && <p className="notice" role="status">{msg}</p>}
    </form>
  );
}

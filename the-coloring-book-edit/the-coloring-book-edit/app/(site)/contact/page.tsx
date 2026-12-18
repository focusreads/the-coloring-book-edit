import type { Metadata } from 'next';
import ContactForm from '@/components/contact-form';
import { Breadcrumbs, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'Contact Our Coloring Book Team', description: 'Contact The Coloring Book Edit with coloring book suggestions, corrections, review questions and ideas for adult, floral, mandala or kids books.', keywords: ['coloring books', 'coloring book suggestions', 'coloring book reviews'], alternates: { canonical: '/contact' } };
export default function Contact() {
  return (
    <div className="wrap"><TrackPage label="Contact Us" /><Breadcrumbs items={[{ label: 'Contact Us' }]} />
      <section className="section" style={{ paddingTop: 28 }}>
        <div className="section-head"><p className="eyebrow">Say hello</p><h1 style={{ fontSize: 44 }}>Contact Us</h1>
        <p>Book suggestions, corrections, or a coloring book you think our readers would love — we read every message.</p></div>
        <ContactForm />
      </section></div>
  );
}

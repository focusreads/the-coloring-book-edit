import type { Metadata } from 'next';
import { Breadcrumbs, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'Privacy Policy', description: 'Privacy Policy for The Coloring Book Edit: what we collect, how first-party analytics works, affiliate-link cookies, and your choices.', alternates: { canonical: '/privacy' } };
export default function Privacy() {
  return (
    <div className="narrow"><TrackPage label="Privacy Policy" /><Breadcrumbs items={[{ label: 'Privacy Policy' }]} />
      <article style={{ padding: '30px 0 64px' }} className="prose">
        <h1 style={{ fontSize: 44 }}>Privacy Policy</h1>
        <p>Last updated: December 13, 2026. This page explains, in plain language, what information The Coloring Book Edit collects and why.</p>
        <h2>What we collect</h2>
        <p>If you contact us, we collect the email address and message details you provide.</p>
        <h2>Website analytics</h2>
        <p>We use our own first-party analytics to understand, in aggregate, which pages and books readers find helpful. When you visit, we record the page visited, the time, and the general source of the visit (for example Pinterest, Google, another website, or direct). To count distinct visitors and visits accurately, your browser stores a random identifier created only for this website, plus a temporary session identifier that expires after 30 minutes of inactivity. These identifiers are random numbers — they are not based on your device characteristics (no fingerprinting), are never shared with other websites, and are not linked to your name or email.</p>
        <p>We do not store your IP address, your browser&apos;s user-agent string, or any precise location. Analytics records are kept for up to 13 months, after which only anonymous daily totals are retained. Analytics data is visible only to our administrators and is never sold.</p>
        <p>If your browser sends a Do Not Track or Global Privacy Control signal, we honor it: no visitor or session identifier is created for you. You can also remove the identifiers at any time by clearing this website&apos;s browser storage; a new random identifier will be created on a later visit unless your browser signals otherwise.</p>
        <h2>Affiliate links and cookies</h2>
        <p>When you click an Amazon affiliate link, Amazon may place cookies on your device to attribute purchases. Amazon&apos;s own privacy policy governs data collected on Amazon&apos;s websites. We do not receive your Amazon password, payment details or order history.</p>
        <h2>How we use information</h2>
        <ul><li>To reply to messages you send us.</li><li>To understand which articles and books readers find helpful, in aggregate.</li></ul>
        <h2>Your choices</h2>
        <p>You may contact us to ask what personal information we hold about you or to request its deletion. We do not sell personal information.</p>
        <h2>Security</h2>
        <p>Admin access is protected by authentication, secrets are kept on the server and never in frontend code, and backups are restricted to authorized administrators.</p>
      </article></div>
  );
}

import type { Metadata } from 'next';
import { Breadcrumbs, TrackPage } from '@/components/site';
export const metadata: Metadata = { title: 'Privacy Policy', description: 'Privacy Policy for The Coloring Book Edit.', alternates: { canonical: '/privacy' } };
export default function Privacy() {
  return (
    <div className="narrow"><TrackPage label="Privacy Policy" /><Breadcrumbs items={[{ label: 'Privacy Policy' }]} />
      <article style={{ padding: '30px 0 64px' }} className="prose">
        <h1 style={{ fontSize: 44 }}>Privacy Policy</h1>
        <p>Last updated: December 11, 2026. This page explains, in plain language, what information The Coloring Book Edit collects and why.</p>
        <h2>What we collect</h2>
        <p>If you subscribe to our newsletter or contact us, we collect the email address and message details you provide, with your consent. If analytics tools such as Google Analytics are configured by the owner, they may collect anonymized usage data such as pages visited, approximate location, device type and referral source (for example, Pinterest or Google).</p>
        <h2>Affiliate links and cookies</h2>
        <p>When you click an Amazon affiliate link, Amazon may place cookies on your device to attribute purchases. Amazon&apos;s own privacy policy governs data collected on Amazon&apos;s websites. We do not receive your Amazon password, payment details or order history.</p>
        <h2>How we use information</h2>
        <ul><li>To send the newsletter you asked for, and only with consent.</li><li>To reply to messages you send us.</li><li>To understand which articles and books readers find helpful, in aggregate.</li></ul>
        <h2>Your choices</h2>
        <p>You may unsubscribe from the newsletter at any time, and you may contact us to ask what personal information we hold about you or to request its deletion. We do not sell personal information.</p>
        <h2>Security</h2>
        <p>Admin access is protected by authentication, secrets are kept on the server and never in frontend code, and backups are restricted to authorized administrators.</p>
      </article></div>
  );
}

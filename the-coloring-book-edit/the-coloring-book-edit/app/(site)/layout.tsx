import { Header, Footer, SiteAnimations } from '@/components/site';
import { fetchLicenseSettings } from '@/lib/license-settings.server';

// The footer shows the Commercial License link only while the
// license feature is enabled (Admin → Commercial License). The
// server value seeds the footer; the footer re-checks the public
// settings endpoint on mount so a toggle shows without waiting for
// ISR regeneration. fetchLicenseSettings never throws.
export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const license = await fetchLicenseSettings();
  return (<><SiteAnimations /><Header /><main>{children}</main><Footer licenseEnabled={license.enabled} /></>);
}

'use client';
import { useEffect } from 'react';
import Script from 'next/script';
import { isValidAdsensePublisherId, isValidAdsenseSlotId } from '@/lib/adsense';

/**
 * AdSense script + reserved ad slot for blog article pages.
 * Renders nothing at all unless a valid ca-pub- Publisher ID is saved in
 * Admin → Settings, so there are no empty ad boxes before approval.
 * With a Publisher ID but no Slot ID, the script loads (Auto ads can work
 * if enabled in the AdSense account) and the reserved space is labeled.
 */
export function AdSenseArticleAds({ publisherId, slotId }: { publisherId?: string; slotId?: string }) {
  const pub = (publisherId || '').trim();
  const slot = (slotId || '').trim();
  const valid = isValidAdsensePublisherId(pub);
  useEffect(() => {
    if (!valid || !isValidAdsenseSlotId(slot)) return;
    try {
      const w = window as unknown as { adsbygoogle?: unknown[] };
      w.adsbygoogle = w.adsbygoogle || [];
      w.adsbygoogle.push({});
    } catch { /* AdSense not ready yet; reserved space stays labeled */ }
  }, [valid, slot]);
  if (!valid) return null;
  return (
    <>
      <Script
        id="adsbygoogle-init"
        async
        strategy="afterInteractive"
        crossOrigin="anonymous"
        src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(pub)}`}
      />
      <div className="ad-slot" aria-label="Advertisement">
        <span className="ad-slot-label">Advertisement</span>
        {isValidAdsenseSlotId(slot) && (
          <ins
            className="adsbygoogle"
            style={{ display: 'block' }}
            data-ad-client={pub}
            data-ad-slot={slot}
            data-ad-format="auto"
            data-full-width-responsive="true"
          />
        )}
      </div>
    </>
  );
}

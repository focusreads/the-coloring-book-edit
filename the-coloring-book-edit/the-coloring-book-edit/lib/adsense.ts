/**
 * Google AdSense preparation.
 *
 * The owner plans to apply for AdSense later. Until he saves a valid
 * Publisher ID (ca-pub-…) in Admin → Settings, nothing AdSense-related
 * loads anywhere and no ad boxes are shown. When a valid ID is saved,
 * the AdSense script and reserved slots appear on blog article pages
 * only (not homepage, not admin). AdSense approval and an ads.txt file
 * will still be required when he applies — see README/report notes.
 */
export const isValidAdsensePublisherId = (v: string | undefined | null): boolean =>
  /^ca-pub-\d{10,}$/.test((v || '').trim());

export const isValidAdsenseSlotId = (v: string | undefined | null): boolean =>
  /^\d{6,}$/.test((v || '').trim());

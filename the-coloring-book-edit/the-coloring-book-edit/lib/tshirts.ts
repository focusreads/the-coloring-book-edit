/**
 * T-Shirts sold via Amazon affiliate links, managed in Admin -> T-Shirts.
 *
 * Persistence: the list is stored as one JSON value in the existing
 * site_settings table under key 'tshirts' (see lib/data.ts), so no SQL or
 * schema change is needed. Women (/t-shirts/women) and Men (/t-shirts/men)
 * pages each show MAXIMUM 30 designs (audience field, default women),
 * mirroring Hoodies; main /t-shirts links to both.
 * Owner rules: real designs only, legitimate Amazon SiteStripe Special
 * Links containing your tag=, original/authorized artwork only — never
 * copied Amazon images, invented prices or ratings.
 */
export type { TShirt } from './types';

export const MAX_TSHIRTS = 30;

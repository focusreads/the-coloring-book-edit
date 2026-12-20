/**
 * Country Lock — typed re-export of the pure logic in core.mjs
 * (2026-12-20). The .mjs file is the implementation so
 * `node --test` exercises the exact production code; this module
 * gives the app typed access. The logic is platform-free (Web
 * Crypto only), so it is safe in the Edge middleware bundle, the
 * Node bypass route, and client Admin code alike.
 */
export {
  BYPASS_COOKIE,
  BYPASS_MAX_AGE_SECONDS,
  DEFAULT_BLOCKED_COUNTRIES,
  normalizeCountry,
  parseCountryList,
  validateCountryListInput,
  parseCountryLockSettings,
  isAlwaysAllowedPath,
  isCrawlerUA,
  isLocalHostname,
  countryFromHeaders,
  decideCountryLock,
  signBypassToken,
  bypassTokenExpiry,
  verifyBypassToken,
  blockPageHtml,
} from './core.mjs';

export interface CountryLockSettings {
  enabled: boolean;
  countries: string[];
}

export interface CountryLockDecision {
  action: 'allow' | 'block';
  reason: string;
}

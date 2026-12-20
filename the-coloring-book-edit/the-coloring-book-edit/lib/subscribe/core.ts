/**
 * Email subscription — typed re-export of the pure logic in
 * core.mjs (2026-12-19). The .mjs file is the implementation so
 * `node --test` exercises the exact production code; this module
 * gives the app typed access.
 */
export {
  SUBSCRIBE_SOURCES,
  FREE_PACK_PATH,
  normalizeEmail,
  isValidSubscribeEmail,
  normalizeSource,
  subscribersToCsv,
} from './core.mjs';

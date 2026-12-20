/**
 * Commercial License — typed re-export of the pure logic in
 * core.mjs (2026-12-19). The .mjs file is the implementation so
 * `node --test` exercises the exact production code; this module
 * gives the app typed access. The logic is platform-free pure JS
 * (no node:crypto), so it is safe in any bundle graph, though
 * license operations themselves run server-side.
 */
export {
  CODE_ALPHABET,
  DEFAULT_TERMS,
  TERMS_SUMMARY,
  sha256Hex,
  md5Hex,
  randomString,
  generateCodeString,
  generateSaltHex,
  normalizeCode,
  formatCode,
  codePrefix,
  isWellFormedCode,
  hashCode,
  timingSafeEqualStr,
  verifyCodeHash,
  attemptSubjectForCode,
  makeReference,
  makeLicenseId,
  normalizeReference,
  isValidReference,
  isValidEmail,
  normalizeEmail,
  validateSecretWord,
  parseAmountToCents,
  formatAmount,
  skrillMd5sig,
  verifySkrillSignature,
  verifySkrill,
  effectiveSkrillEmail,
  effectiveSkrillSecret,
  methodAvailable,
} from './core.mjs';

export type RandomBytesFn = (n: number) => Uint8Array;

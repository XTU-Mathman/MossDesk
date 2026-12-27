/**
 * Shared HTTP response & request validation helpers (#4.E).
 */

/** @param {string} message @param {number} [status=400] */
export function httpError(message, status = 400) {
  /** @type {Error & { status?: number }} */
  const err = new Error(message);
  err.status = status;
  return err;
}

/**
 * Parse a trimmed non-empty string with length clamp.
 * @param {unknown} value
 * @param {{ maxLen?: number, fallback?: string }} [opts]
 */
export function asString(value, opts = {}) {
  const maxLen = opts.maxLen ?? 4000;
  const fallback = opts.fallback ?? '';
  const s = value === undefined || value === null ? fallback : String(value).trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

/**
 * Parse a bounded integer.
 * @param {unknown} value
 * @param {{ min?: number, max?: number, fallback?: number }} [opts]
 */
export function asInt(value, opts = {}) {
  const min = opts.min ?? Number.MIN_SAFE_INTEGER;
  const max = opts.max ?? Number.MAX_SAFE_INTEGER;
  const fallback = opts.fallback ?? 0;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

/**
 * Validate an enum value against an allowed set.
 * @template {string} T
 * @param {unknown} value
 * @param {readonly T[]} allowed
 * @param {T} fallback
 * @returns {T}
 */
export function asEnum(value, allowed, fallback) {
  const s = String(value ?? '');
  return allowed.includes(/** @type {T} */ (s)) ? /** @type {T} */ (s) : fallback;
}

/**
 * Safely parse YYYY-MM-DD date string with fallback.
 * @param {unknown} value
 * @param {string} fallback
 */
export function asDateStr(value, fallback) {
  const s = String(value ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fallback;
}

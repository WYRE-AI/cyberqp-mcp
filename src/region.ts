/**
 * CyberQP region allowlist (WYREAI-2375).
 *
 * CyberQP hosts tenants in a US and an EU region. The upstream API host is
 * chosen ONLY from this fixed map, keyed by a short region code. A caller can
 * never supply a URL, hostname, or path, so region selection cannot be turned
 * into SSRF.
 */

/**
 * The complete allowlist of CyberQP regions and their fixed API base URLs.
 * Frozen so callers cannot add hosts at runtime. Never derive a base URL from
 * caller input other than by looking up a validated key in this map.
 */
export const REGION_BASE_URLS = Object.freeze({
  us: 'https://us.getquickpass.com',
  eu: 'https://eu.getquickpass.com',
} as const);

/** A supported CyberQP region code: 'us' or 'eu'. */
export type CyberQpRegion = keyof typeof REGION_BASE_URLS;

/**
 * Region used when no region is supplied (undefined, null, empty, or
 * whitespace-only): 'us', matching the connector's previous US-only behavior.
 */
export const DEFAULT_REGION: CyberQpRegion = 'us';

/** Kept for backwards compatibility: the default (US) API base URL. */
export const BASE_URL = REGION_BASE_URLS.us;

/**
 * Fixed error message for a rejected region. It names the allowed values and
 * never includes the rejected input, so untrusted header or env values are not
 * echoed back to callers or written to logs.
 */
export const INVALID_REGION_MESSAGE =
  'Invalid CyberQP region: expected "us" or "eu" (X-CyberQP-Region header or CYBERQP_REGION).';

/**
 * Thrown when a region value is not in the allowlist after trim/lowercase, or
 * when a base URL is requested for an unknown region. Callers must not fall
 * back to a default region after this error.
 */
export class CyberQpRegionError extends Error {
  constructor(message: string = INVALID_REGION_MESSAGE) {
    super(message);
    this.name = 'CyberQpRegionError';
  }
}

/**
 * Type guard: true only if `value` is exactly an allowlisted region key
 * ('us' or 'eu'). It does not trim or lowercase, so callers should normalize
 * first (see normalizeRegion). Own-property lookup means prototype keys such
 * as 'constructor' or '__proto__' return false.
 */
export function isCyberQpRegion(value: string): value is CyberQpRegion {
  return Object.prototype.hasOwnProperty.call(REGION_BASE_URLS, value);
}

/**
 * Normalize and validate a region value.
 * - undefined / null / empty / whitespace-only -> 'us'
 * - 'us' / 'eu' (any case, surrounding whitespace ignored)
 * - anything else -> throws CyberQpRegionError
 */
export function normalizeRegion(value: string | null | undefined): CyberQpRegion {
  if (value === undefined || value === null) return DEFAULT_REGION;
  if (typeof value !== 'string') throw new CyberQpRegionError();
  const normalized = value.trim().toLowerCase();
  if (normalized === '') return DEFAULT_REGION;
  if (isCyberQpRegion(normalized)) return normalized;
  throw new CyberQpRegionError();
}

/** Map an already-validated region to its fixed API base URL. */
export function baseUrlForRegion(region: CyberQpRegion): string {
  if (!isCyberQpRegion(region)) throw new CyberQpRegionError();
  return REGION_BASE_URLS[region];
}

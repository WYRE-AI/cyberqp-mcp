/**
 * CyberQP region allowlist (WYREAI-2375).
 *
 * CyberQP hosts tenants in a US and an EU region. The upstream API host is
 * chosen ONLY from this fixed map, keyed by a short region code. A caller can
 * never supply a URL, hostname, or path, so region selection cannot be turned
 * into SSRF.
 */

export const REGION_BASE_URLS = Object.freeze({
  us: 'https://us.getquickpass.com',
  eu: 'https://eu.getquickpass.com',
} as const);

export type CyberQpRegion = keyof typeof REGION_BASE_URLS;

export const DEFAULT_REGION: CyberQpRegion = 'us';

/** Kept for backwards compatibility: the default (US) API base URL. */
export const BASE_URL = REGION_BASE_URLS.us;

export const INVALID_REGION_MESSAGE =
  'Invalid CyberQP region: expected "us" or "eu" (X-CyberQP-Region header or CYBERQP_REGION).';

export class CyberQpRegionError extends Error {
  constructor(message: string = INVALID_REGION_MESSAGE) {
    super(message);
    this.name = 'CyberQpRegionError';
  }
}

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

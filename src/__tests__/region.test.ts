/**
 * CyberQP US/EU region allowlist (WYREAI-2375): helper + client base URL.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CyberQpRegionError,
  REGION_BASE_URLS,
  baseUrlForRegion,
  normalizeRegion,
} from '../region.js';
import { getBaseUrl, runWithCredentials, runWithRegion } from '../client.js';
import { handleTenantTool } from '../tools/tenant.js';
import { jsonResponse } from './test-helpers.js';

const INVALID = [
  'https://evil.example',
  'http://169.254.169.254',
  'ap',
  'apac',
  'us.getquickpass.com',
  'eu.getquickpass.com',
  'https://eu.getquickpass.com',
  'us/../x',
  'u s',
  'us,eu',
  'eu ',
].filter((v) => v.trim().toLowerCase() !== 'eu'); // 'eu ' is valid; keep list pure

describe('normalizeRegion', () => {
  it.each([undefined, null, '', '   '])('defaults %j to us', (value) => {
    expect(normalizeRegion(value)).toBe('us');
  });

  it.each([
    ['us', 'us'],
    ['eu', 'eu'],
    ['EU', 'eu'],
    [' us ', 'us'],
    ['\tEu\n', 'eu'],
  ])('accepts %j as %s', (value, expected) => {
    expect(normalizeRegion(value)).toBe(expected);
  });

  it.each(INVALID)('rejects %j', (value) => {
    expect(() => normalizeRegion(value)).toThrow(CyberQpRegionError);
    expect(() => normalizeRegion(value)).toThrow('expected "us" or "eu"');
  });

  it('rejects prototype keys', () => {
    expect(() => normalizeRegion('constructor')).toThrow(CyberQpRegionError);
    expect(() => normalizeRegion('__proto__')).toThrow(CyberQpRegionError);
  });

  it('maps only to the fixed hosts', () => {
    expect(baseUrlForRegion('us')).toBe('https://us.getquickpass.com');
    expect(baseUrlForRegion('eu')).toBe('https://eu.getquickpass.com');
    expect(Object.keys(REGION_BASE_URLS).sort()).toEqual(['eu', 'us']);
  });
});

describe('client base URL', () => {
  const fetchMock = vi.fn();
  let savedRegion: string | undefined;

  beforeEach(() => {
    savedRegion = process.env.CYBERQP_REGION;
    delete process.env.CYBERQP_REGION;
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (savedRegion === undefined) delete process.env.CYBERQP_REGION;
    else process.env.CYBERQP_REGION = savedRegion;
  });

  async function calledUrl(run: <T>(fn: () => T) => T): Promise<string> {
    fetchMock.mockResolvedValueOnce(jsonResponse({ name: 'x' }));
    await run(() => handleTenantTool('cyberqp_get_tenant_company_data', {}));
    return fetchMock.mock.calls.at(-1)![0] as string;
  }

  it('defaults to US', async () => {
    expect(getBaseUrl()).toBe('https://us.getquickpass.com');
    const url = await calledUrl((fn) => runWithCredentials({ accessToken: 't' }, fn));
    expect(url).toBe('https://us.getquickpass.com/api/v1/tenants/company-data');
  });

  it.each([
    ['us', 'https://us.getquickpass.com'],
    ['eu', 'https://eu.getquickpass.com'],
    ['EU', 'https://eu.getquickpass.com'],
    [' us ', 'https://us.getquickpass.com'],
  ])('uses the per-request credential region %j', async (region, host) => {
    const url = await calledUrl((fn) => runWithCredentials({ accessToken: 't', region }, fn));
    expect(url).toBe(`${host}/api/v1/tenants/company-data`);
  });

  it('honors CYBERQP_REGION when no per-request region is set', async () => {
    process.env.CYBERQP_REGION = ' EU ';
    const url = await calledUrl((fn) => runWithCredentials({ accessToken: 't' }, fn));
    expect(url).toBe('https://eu.getquickpass.com/api/v1/tenants/company-data');
  });

  it('per-request region wins over CYBERQP_REGION', async () => {
    process.env.CYBERQP_REGION = 'eu';
    const url = await calledUrl((fn) => runWithCredentials({ accessToken: 't', region: 'us' }, fn));
    expect(url.startsWith('https://us.getquickpass.com/')).toBe(true);
    expect(runWithRegion('us', () => getBaseUrl())).toBe('https://us.getquickpass.com');
  });

  it('isolates concurrent per-request regions', async () => {
    const [a, b] = await Promise.all([
      runWithCredentials({ accessToken: 'a', region: 'eu' }, async () => {
        await new Promise((r) => setTimeout(r, 5));
        return getBaseUrl();
      }),
      runWithCredentials({ accessToken: 'b', region: 'us' }, async () => getBaseUrl()),
    ]);
    expect(a).toBe('https://eu.getquickpass.com');
    expect(b).toBe('https://us.getquickpass.com');
    expect(getBaseUrl()).toBe('https://us.getquickpass.com');
  });

  it.each(INVALID)('throws and never calls fetch for credential region %j', async (region) => {
    const result = await runWithCredentials({ accessToken: 't', region }, () =>
      handleTenantTool('cyberqp_get_tenant_company_data', {}).catch((e: unknown) => e)
    );
    expect(() => runWithCredentials({ accessToken: 't', region }, () => getBaseUrl())).toThrow(CyberQpRegionError);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(JSON.stringify(result)).not.toContain('evil');
  });

  it('throws for an invalid CYBERQP_REGION', () => {
    process.env.CYBERQP_REGION = 'https://evil.example';
    expect(() => getBaseUrl()).toThrow(CyberQpRegionError);
  });
});

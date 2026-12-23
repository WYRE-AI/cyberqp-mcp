/**
 * X-CyberQP-Region handling on the HTTP transport (WYREAI-2375).
 * Only 'us' and 'eu' (trim/lowercase) are accepted; anything else is 400.
 */
import { createHmac } from 'node:crypto';
import type { Server } from 'node:http';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { startHttpTransport } from '../http.js';

const S2S_SECRET = 'region-test-s2s-secret';
const realFetch = globalThis.fetch.bind(globalThis);
const servers: Server[] = [];
let vendorUrls: string[] = [];
let savedRegion: string | undefined;

const ENV_KEYS = [
  'CONDUIT_S2S_SECRET',
  'MCP_ALLOW_INSECURE_DEV',
  'MCP_HTTP_PORT',
  'MCP_HTTP_HOST',
  'AUTH_MODE',
  'CYBERQP_ACCESS_TOKEN',
  'CYBERQP_REGION',
  'LOG_LEVEL',
  'MCP_TRANSPORT',
] as const;
const savedEnv = new Map<string, string | undefined>();

function s2s(): string {
  const message = `t=${Math.floor(Date.now() / 1000)}`;
  return `${message},v1=${createHmac('sha256', S2S_SECRET).update(message).digest('hex')}`;
}

async function listen(): Promise<number> {
  const server = await startHttpTransport();
  servers.push(server);
  const bound = server.address();
  if (!bound || typeof bound === 'string') throw new Error('no port');
  return bound.port;
}

const companyCall = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'tools/call',
  params: { name: 'cyberqp_get_tenant_company_data', arguments: {} },
});

async function call(port: number, extra: Record<string, string> = {}, gateway = true) {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json, text/event-stream',
    'x-gateway-s2s': s2s(),
    ...(gateway ? { 'x-cyberqp-access-token': 'tenant-token' } : {}),
    ...extra,
  };
  const res = await realFetch(`http://127.0.0.1:${port}/mcp`, { method: 'POST', headers, body: companyCall });
  return { status: res.status, body: await res.text() };
}

beforeAll(() => {
  for (const key of ENV_KEYS) savedEnv.set(key, process.env[key]);
});

afterAll(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

beforeEach(() => {
  savedRegion = process.env.CYBERQP_REGION;
  process.env.MCP_HTTP_PORT = '0';
  process.env.MCP_HTTP_HOST = '127.0.0.1';
  process.env.LOG_LEVEL = 'error';
  process.env.CONDUIT_S2S_SECRET = S2S_SECRET;
  process.env.AUTH_MODE = 'gateway';
  delete process.env.MCP_ALLOW_INSECURE_DEV;
  delete process.env.MCP_TRANSPORT;
  delete process.env.CYBERQP_REGION;
  process.env.CYBERQP_ACCESS_TOKEN = 'env-token';
  vendorUrls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.startsWith('http://127.0.0.1')) return realFetch(input, init);
      vendorUrls.push(url);
      return new Response(JSON.stringify({ name: 'Acme' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    })
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  if (savedRegion === undefined) delete process.env.CYBERQP_REGION;
  else process.env.CYBERQP_REGION = savedRegion;
  while (servers.length > 0) {
    const server = servers.pop()!;
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

const US = 'https://us.getquickpass.com/api/v1/tenants/company-data';
const EU = 'https://eu.getquickpass.com/api/v1/tenants/company-data';

describe('gateway mode: X-CyberQP-Region', () => {
  it('defaults to US when the header is absent', async () => {
    const port = await listen();
    expect((await call(port)).status).toBe(200);
    expect(vendorUrls).toEqual([US]);
  });

  it.each([
    ['us', US],
    ['eu', EU],
    ['EU', EU],
    [' us ', US],
  ])('routes %j to %s', async (region, expected) => {
    const port = await listen();
    expect((await call(port, { 'x-cyberqp-region': region })).status).toBe(200);
    expect(vendorUrls).toEqual([expected]);
  });

  it('ignores CYBERQP_REGION and defaults to US when the header is absent', async () => {
    process.env.CYBERQP_REGION = 'eu';
    const port = await listen();
    expect((await call(port)).status).toBe(200);
    expect(vendorUrls).toEqual([US]);
  });

  it.each(['https://evil.example', 'ap', 'us.getquickpass.com', 'https://eu.getquickpass.com', '//evil.example'])(
    'rejects %j with 400 and makes no vendor call',
    async (region) => {
      const port = await listen();
      const res = await call(port, { 'x-cyberqp-region': region });
      expect(res.status).toBe(400);
      expect(res.body).toContain('X-CyberQP-Region');
      expect(res.body).not.toContain('evil');
      expect(vendorUrls).toEqual([]);
    }
  );

  it('keeps concurrent US and EU requests isolated', async () => {
    const port = await listen();
    const results = await Promise.all([
      call(port, { 'x-cyberqp-region': 'eu' }),
      call(port, { 'x-cyberqp-region': 'us' }),
      call(port, { 'x-cyberqp-region': 'eu' }),
      call(port),
    ]);
    for (const r of results) expect(r.status).toBe(200);
    expect(vendorUrls.filter((u) => u === EU)).toHaveLength(2);
    expect(vendorUrls.filter((u) => u === US)).toHaveLength(2);
  });

  it('still returns 401 before 400 when the gateway token is missing', async () => {
    const port = await listen();
    const res = await realFetch(`http://127.0.0.1:${port}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'x-gateway-s2s': s2s(),
        'x-cyberqp-region': 'https://evil.example',
      },
      body: companyCall,
    });
    expect(res.status).toBe(401);
  });
});

describe('single-tenant HTTP (AUTH_MODE=env): region', () => {
  beforeEach(() => {
    process.env.AUTH_MODE = 'env';
  });

  it('uses CYBERQP_REGION=eu when no header is sent', async () => {
    process.env.CYBERQP_REGION = 'eu';
    const port = await listen();
    expect((await call(port, {}, false)).status).toBe(200);
    expect(vendorUrls).toEqual([EU]);
  });

  it('lets X-CyberQP-Region override CYBERQP_REGION per request', async () => {
    process.env.CYBERQP_REGION = 'eu';
    const port = await listen();
    expect((await call(port, { 'x-cyberqp-region': 'US' }, false)).status).toBe(200);
    expect(vendorUrls).toEqual([US]);
  });

  it('rejects an invalid header with 400', async () => {
    const port = await listen();
    expect((await call(port, { 'x-cyberqp-region': 'ap' }, false)).status).toBe(400);
    expect(vendorUrls).toEqual([]);
  });

  it('refuses to start with an invalid CYBERQP_REGION', async () => {
    process.env.CYBERQP_REGION = 'https://evil.example';
    const exit = vi.spyOn(process, 'exit').mockImplementation(((code?: number) => {
      throw new Error(`process.exit:${String(code)}`);
    }) as typeof process.exit);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(startHttpTransport()).rejects.toThrow('process.exit:1');
    exit.mockRestore();
  });
});

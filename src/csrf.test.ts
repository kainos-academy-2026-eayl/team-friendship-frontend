import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createApp } from './app';
import { createCsrfToken } from './controllers/csrfProtection';
import { csrfHeaders } from './testFixtures';

const loginBodies: unknown[] = [];

async function listen(app: express.Express): Promise<[Server, string]> {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  return [server, `http://127.0.0.1:${port}`];
}

describe('CSRF protection', () => {
  let backendServer: Server;
  let frontendServer: Server;
  let baseUrl: string;
  const originalBackendUrl = process.env.BACKEND_URL;

  beforeAll(async () => {
    const backend = express();
    backend.use(express.json());
    backend.post('/login', (req, res) => {
      loginBodies.push(req.body);
      res.status(401).json({ error: 'Invalid email or password.' });
    });
    let backendUrl: string;
    [backendServer, backendUrl] = await listen(backend);
    process.env.BACKEND_URL = backendUrl;
    [frontendServer, baseUrl] = await listen(createApp());
  });

  beforeEach(() => {
    loginBodies.length = 0;
  });

  afterAll(async () => {
    if (originalBackendUrl === undefined) {
      delete process.env.BACKEND_URL;
    } else {
      process.env.BACKEND_URL = originalBackendUrl;
    }
    for (const server of [frontendServer, backendServer]) {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  const postLogin = (headers: Record<string, string>, extra = {}) =>
    fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...headers,
      },
      body: new URLSearchParams({
        email: 'ada@example.com',
        password: 'Secret123!',
        ...extra,
      }),
      redirect: 'manual',
    });

  it('issues an HttpOnly token cookie and embeds the same token in forms', async () => {
    const response = await fetch(`${baseUrl}/login`);
    const [setCookie] = response.headers.getSetCookie();
    const html = await response.text();

    expect(setCookie).toMatch(/^__Host-csrf=[^;]+;.*HttpOnly/);
    expect(setCookie).toMatch(/Secure/);
    expect(setCookie).toMatch(/SameSite=Lax/);
    const token = setCookie?.split(';')[0]?.split('=')[1];
    expect(html).toContain(`name="_csrf" value="${token}"`);
  });

  it('rejects a POST without a token before contacting the backend', async () => {
    const response = await postLogin({});

    expect(response.status).toBe(403);
    expect(loginBodies).toEqual([]);
  });

  it('rejects a token that does not match the cookie', async () => {
    const { cookie } = csrfHeaders();
    const response = await postLogin({
      cookie: cookie ?? '',
      'x-csrf-token': createCsrfToken('test'.repeat(8)),
    });

    expect(response.status).toBe(403);
    expect(loginBodies).toEqual([]);
  });

  it('rejects a matching cookie and token not signed by the server', async () => {
    const forged = createCsrfToken('attacker'.repeat(4));
    const response = await postLogin({
      cookie: `__Host-csrf=${forged}`,
      'x-csrf-token': forged,
    });

    expect(response.status).toBe(403);
    expect(loginBodies).toEqual([]);
  });

  it('accepts the form token and does not forward it to the backend', async () => {
    const page = await fetch(`${baseUrl}/login`);
    const cookie = page.headers.getSetCookie()[0]?.split(';')[0] ?? '';
    const token = (await page.text()).match(
      /name="_csrf" value="([^"]+)"/,
    )?.[1];

    const response = await postLogin({ cookie }, { _csrf: token ?? '' });

    expect(response.status).toBe(200);
    expect(loginBodies).toEqual([
      { email: 'ada@example.com', password: 'Secret123!' },
    ]);
  });

  it('refuses to start without a signing secret', () => {
    vi.stubEnv('CSRF_SECRET', '');
    try {
      expect(() => createApp()).toThrow(/CSRF_SECRET/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

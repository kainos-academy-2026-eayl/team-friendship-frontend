import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { expect, onTestFinished, test, vi } from 'vitest';
import { createApp } from './app';
import { IpAttemptLimiter } from './services/ipAttemptLimiter';
import { csrfHeaders, resetLinkCookie } from './testFixtures';

const nativeFetch = globalThis.fetch.bind(globalThis);

const routes = [
  {
    path: '/register',
    limit: 5,
    status: 302,
    body: { password: 'Strong123!Ab', confirmPassword: 'Strong123!Ab' },
    emailField: 'customerEmail',
    cookie: undefined,
  },
  {
    path: '/forgot_password',
    limit: 3,
    status: 302,
    body: {},
    emailField: 'email',
    cookie: undefined,
  },
  {
    path: '/reset_password',
    limit: 5,
    status: 200,
    body: { newPassword: 'Strong123!Ab', confirmPassword: 'Strong123!Ab' },
    emailField: 'email',
    cookie: resetLinkCookie(),
  },
];

test.each(routes)(
  '$path applies a per-IP limit despite spoofed forwarded addresses',
  async ({ path, limit, status, body, emailField, cookie }) => {
    vi.stubEnv('CONTAINER_APP_NAME', 'frontend');
    const backendFetch = vi.fn(async () =>
      Response.json({ message: 'Success' }),
    );
    vi.stubGlobal('fetch', backendFetch);
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const server = createApp().listen(0, '127.0.0.1');
    onTestFinished(async () => {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      warning.mockRestore();
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    });
    await once(server, 'listening');
    const { port } = server.address() as AddressInfo;

    const post = (forwardedFor: string, email: string) =>
      nativeFetch(`http://127.0.0.1:${port}${path}`, {
        method: 'POST',
        headers: {
          ...csrfHeaders(cookie),
          'content-type': 'application/x-www-form-urlencoded',
          'x-forwarded-for': forwardedFor,
        },
        body: new URLSearchParams({ ...body, [emailField]: email }),
        redirect: 'manual',
      });

    for (let i = 0; i < limit; i++) {
      const response = await post(
        `198.51.100.${i + 1}, 192.0.2.1`,
        `user${i}@example.com`,
      );
      expect(response.status).toBe(status);
    }
    expect(backendFetch).toHaveBeenCalledTimes(limit);

    const blocked = await post('203.0.113.1, 192.0.2.1', 'other@example.com');
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    expect(blocked.headers.get('ratelimit')).toContain(`limit=${limit}`);
    expect(blocked.headers.get('ratelimit-policy')).toBe(`${limit};w=60`);
    expect(backendFetch).toHaveBeenCalledTimes(limit);
    expect(warning).toHaveBeenCalledWith('IP rate limit exceeded', {
      endpoint: path,
    });

    expect((await post('192.0.2.2', 'different@example.com')).status).toBe(
      status,
    );
    expect(backendFetch).toHaveBeenCalledTimes(limit + 1);
  },
);

test('invalid registration attempts count towards the limit without blocking password visibility', async () => {
  vi.stubEnv('CONTAINER_APP_NAME', 'frontend');
  const backendFetch = vi.fn();
  vi.stubGlobal('fetch', backendFetch);
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const server = createApp().listen(0, '127.0.0.1');
  onTestFinished(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    warning.mockRestore();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  const post = (path: string) =>
    nativeFetch(`http://127.0.0.1:${port}${path}`, {
      method: 'POST',
      headers: {
        ...csrfHeaders(),
        'content-type': 'application/x-www-form-urlencoded',
        'x-forwarded-for': '192.0.2.1',
      },
      body: new URLSearchParams({
        password: 'weak',
        confirmPassword: 'weak',
        togglePassword: 'password',
      }),
    });

  for (let attempt = 0; attempt < 5; attempt++) {
    expect((await post('/register')).status).toBe(400);
  }
  const blocked = await post('/register');
  expect(blocked.status).toBe(429);
  expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
  expect(backendFetch).not.toHaveBeenCalled();

  const toggle = await post('/register/toggle-password');
  expect(toggle.status).toBe(200);
  expect(await toggle.text()).toContain('name="password" type="text"');
});

test('Azure mode rejects missing or invalid ingress addresses', async () => {
  vi.stubEnv('CONTAINER_APP_NAME', 'frontend');
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const server = createApp().listen(0, '127.0.0.1');
  onTestFinished(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((closeError) =>
        closeError ? reject(closeError) : resolve(),
      );
    });
    error.mockRestore();
    vi.unstubAllEnvs();
  });
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;

  for (const headers of [{}, { 'x-forwarded-for': '192.0.2.1, invalid' }]) {
    const response = await nativeFetch(`http://127.0.0.1:${port}/register`, {
      method: 'POST',
      headers: { ...csrfHeaders(), ...headers },
    });
    expect(response.status).toBe(503);
  }
  expect(error).toHaveBeenCalledTimes(2);
});

test('same-origin checks reject cross-origin requests before controller actions', async () => {
  vi.stubEnv('CONTAINER_APP_NAME', 'frontend');
  const server = createApp().listen(0, '127.0.0.1');
  onTestFinished(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    vi.unstubAllEnvs();
  });
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;

  const crossOrigin = await nativeFetch(
    `http://127.0.0.1:${port}/forgot_password`,
    {
      method: 'POST',
      headers: {
        ...csrfHeaders(),
        origin: 'https://attacker.example',
        'x-forwarded-for': '192.0.2.1',
      },
      redirect: 'manual',
    },
  );
  expect(crossOrigin.status).toBe(403);

  const sameOrigin = await nativeFetch(
    `http://127.0.0.1:${port}/forgot_password`,
    {
      method: 'POST',
      headers: {
        ...csrfHeaders(),
        origin: `http://127.0.0.1:${port}`,
        'x-forwarded-for': '192.0.2.1',
      },
      redirect: 'manual',
    },
  );
  expect(sameOrigin.status).toBe(302);
});

test('direct connections ignore forwarded headers', async () => {
  vi.stubEnv('CONTAINER_APP_NAME', '');
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const server = createApp().listen(0, '127.0.0.1');
  onTestFinished(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    warning.mockRestore();
    vi.unstubAllEnvs();
  });
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;

  for (let i = 0; i < 4; i++) {
    const response = await nativeFetch(
      `http://127.0.0.1:${port}/forgot_password`,
      {
        method: 'POST',
        headers: { ...csrfHeaders(), 'x-forwarded-for': `192.0.2.${i + 1}` },
        redirect: 'manual',
      },
    );
    expect(response.status).toBe(i < 3 ? 302 : 429);
  }
});

test.each([
  {
    name: 'equivalent IPv4 and mapped IPv6 addresses',
    addresses: [
      '192.0.2.1',
      '::ffff:192.0.2.1',
      '192.0.2.1',
      '::ffff:c000:201',
    ],
  },
  {
    name: 'IPv6 addresses within the same /56',
    addresses: [
      '2001:db8:1234:1200::1',
      '2001:db8:1234:1201::1',
      '2001:db8:1234:12fe::1',
      '2001:db8:1234:12ff::1',
    ],
  },
])('$name share a limit', async ({ addresses }) => {
  vi.stubEnv('CONTAINER_APP_NAME', 'frontend');
  const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const server = createApp().listen(0, '127.0.0.1');
  onTestFinished(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    warning.mockRestore();
    vi.unstubAllEnvs();
  });
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;

  for (const [index, ip] of addresses.entries()) {
    const response = await nativeFetch(
      `http://127.0.0.1:${port}/forgot_password`,
      {
        method: 'POST',
        headers: { ...csrfHeaders(), 'x-forwarded-for': ip },
        redirect: 'manual',
      },
    );
    expect(response.status).toBe(index < 3 ? 302 : 429);
  }
});

test('IP attempt limits reset when the one-minute window expires', () => {
  let now = 1_000;
  const limiter = new IpAttemptLimiter(2, 60_000, () => now);

  expect(limiter.consume('192.0.2.1')).toMatchObject({
    allowed: true,
    remaining: 1,
  });
  expect(limiter.consume('192.0.2.1')).toMatchObject({
    allowed: true,
    remaining: 0,
  });
  expect(limiter.consume('192.0.2.1')).toMatchObject({
    allowed: false,
    retryAfterSeconds: 60,
  });

  now += 60_000;
  expect(limiter.consume('192.0.2.1')).toMatchObject({
    allowed: true,
    remaining: 1,
  });
});

test('frontend shows backend rate-limit errors across different client IPs', async () => {
  vi.stubEnv('CONTAINER_APP_NAME', 'frontend');
  const backendFetch = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ message: 'Success' }))
    .mockResolvedValueOnce(Response.json({ message: 'Success' }))
    .mockResolvedValueOnce(Response.json({ message: 'Success' }))
    .mockResolvedValueOnce(
      Response.json(
        { error: 'Too many requests. Please try again later.' },
        { status: 429 },
      ),
    );
  vi.stubGlobal('fetch', backendFetch);
  const server = createApp().listen(0, '127.0.0.1');
  onTestFinished(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;

  for (let i = 1; i <= 4; i++) {
    const response = await nativeFetch(
      `http://127.0.0.1:${port}/forgot_password`,
      {
        method: 'POST',
        headers: {
          ...csrfHeaders(),
          'content-type': 'application/x-www-form-urlencoded',
          'x-forwarded-for': `192.0.2.${i}`,
        },
        body: new URLSearchParams({ email: 'same@example.com' }),
        redirect: 'manual',
      },
    );
    expect(response.status).toBe(302);
    if (i === 4) {
      expect(response.headers.get('location')).toContain(
        'Too%20many%20requests',
      );
    }
  }
  expect(backendFetch).toHaveBeenCalledTimes(4);
});

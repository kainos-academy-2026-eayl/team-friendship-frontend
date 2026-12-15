import { once } from 'node:events';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from 'vitest';
import { createApp } from './app';
import { checkoutProducts, csrfHeaders, resetLinkCookie } from './testFixtures';

const LOGGED_IN = 'access_token=test-access-token';

function createFakeBackend() {
  const backend = express();
  backend.get('/me', (req, res) => {
    if (req.get('authorization') !== 'Bearer test-access-token') {
      res.status(401).json({ error: 'Invalid or expired access token' });
      return;
    }
    res.json({ customerId: 1 });
  });
  backend.get('/products', (_req, res) => {
    res.json({ products: checkoutProducts });
  });
  backend.get('/basket/:customerId', (_req, res) => {
    res.json({ basket: [] });
  });
  backend.post('/register', (_req, res) => {
    res.status(400).json({ message: 'Invalid email or password.' });
  });
  return backend;
}

import { vi } from 'vitest';

const nativeFetch = globalThis.fetch.bind(globalThis);

describe('HTTP application', () => {
  let server: Server;
  let backendServer: Server;
  let baseUrl: string;
  const originalBackendUrl = process.env.BACKEND_URL;

  beforeAll(async () => {
    backendServer = createFakeBackend().listen(0, '127.0.0.1');
    await once(backendServer, 'listening');
    const { port: backendPort } = backendServer.address() as AddressInfo;
    process.env.BACKEND_URL = `http://127.0.0.1:${backendPort}`;
  });

  beforeEach(async () => {
    server = createApp().listen(0, '127.0.0.1');
    await once(server, 'listening');

    const address = server.address();
    if (!address || typeof address === 'string') {
      throw new Error('Expected the test server to listen on a TCP port');
    }
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    if (originalBackendUrl === undefined) {
      delete process.env.BACKEND_URL;
    } else {
      process.env.BACKEND_URL = originalBackendUrl;
    }
    await new Promise<void>((resolve, reject) => {
      backendServer.close((error) => (error ? reject(error) : resolve()));
    });
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('shows featured product images and a browse link on the home page', async () => {
    const response = await fetch(`${baseUrl}/home`);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain('Best selling products');
    expect(body).toContain(
      'href="/product_browse" id="view-all-products">View all products</a>',
    );
    expect(body).toContain('href="/login"');
    expect(body).toContain('href="/register"');
    for (const [image, name] of [
      ['monopoly.webp', 'Monopoly'],
      ['catan.webp', 'Catan'],
      ['cluedo.webp', 'Cluedo'],
    ]) {
      expect(body).toContain(
        `src="/images/products_images/${image}" alt="${name}"`,
      );
      const imageResponse = await fetch(
        `${baseUrl}/images/products_images/${image}`,
      );
      expect(imageResponse.status).toBe(200);
      expect(imageResponse.headers.get('content-type')).toContain('image/webp');
    }
  });

  it('hides the login and register buttons on the home page when logged in', async () => {
    const loggedOut = await (await fetch(`${baseUrl}/home`)).text();
    expect(loggedOut).toContain('id="login-button"');
    expect(loggedOut).toContain('id="register-button"');

    const loggedIn = await (
      await fetch(`${baseUrl}/home`, { headers: { cookie: LOGGED_IN } })
    ).text();
    expect(loggedIn).not.toContain('id="login-button"');
    expect(loggedIn).not.toContain('id="register-button"');
    expect(loggedIn).toContain('id="view-all-products"');
  });

  it('renders a continuous carousel without pagination links', async () => {
    const body = await (await fetch(`${baseUrl}/home`)).text();
    expect(body.match(/class="product-card"/g)).toHaveLength(6);
    expect(body).not.toContain('featuredPage');
    expect(body).not.toContain('Page 1 of');
    expect(body).toContain('aria-label="Next product"');
    expect(body).toContain('aria-label="Previous product" disabled');
    expect(body).toContain('src="/scripts/home-carousel.js" defer');
    expect(body).toContain('id="home-products" tabindex="0"');
    const script = await fetch(`${baseUrl}/scripts/home-carousel.js`);
    expect(script.status).toBe(200);
    expect(await script.text()).toContain('carousel.scrollTo');
  });

  it('includes the remaining featured images for sliding without a reload', async () => {
    const body = await (await fetch(`${baseUrl}/home`)).text();
    for (const [image, name] of [
      ['furby.webp', 'Furby'],
      ['hulaHoop.webp', 'Hula hoop'],
      ['gameOfLife.webp', 'Game of Life'],
    ]) {
      expect(body).toContain(
        `src="/images/products_images/${image}" alt="${name}"`,
      );
      expect(
        (await fetch(`${baseUrl}/images/products_images/${image}`)).status,
      ).toBe(200);
    }
    expect(body).toContain('alt="Monopoly"');
    expect(body).toContain('id="view-all-products"');
  });

  it('provides server-side eye controls for both registration passwords', async () => {
    const response = await fetch(`${baseUrl}/register`);
    const html = await response.text();
    expect(html).toContain('aria-controls="password"');
    expect(html).toContain('aria-controls="confirm-password"');
    expect(
      html.match(/formaction="\/register\/toggle-password"/g),
    ).toHaveLength(2);
    expect(html).not.toContain('/scripts/password-toggle.js');
    expect(html).not.toContain('/scripts/password-validation.js');
  });

  it('serves the login page', async () => {
    const response = await fetch(`${baseUrl}/login`);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(body).toContain('<h1 id="login-title">E-commerce login</h1>');
    expect(body).toContain('method="post" action="/login"');
    expect(body).toContain('href="/register"');
    expect(body).not.toContain('/scripts/login.js');
    expect(body).toContain('name="password" type="password"');
    expect(body).toContain('name="togglePassword" value="password"');
    expect(body).toContain('formaction="/login/toggle-password"');
    expect(body).toContain('<script src="/scripts/theme.js"></script>');
    expect(body).toContain(
      '<link rel="stylesheet" href="/styles/ecommerce.css">',
    );
  });

  it('shows an already logged in message instead of the login form', async () => {
    const response = await fetch(`${baseUrl}/login`, {
      headers: { cookie: LOGGED_IN },
    });
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain('<h1 id="login-title">Already logged in</h1>');
    expect(body).toContain('You are already logged in.');
    expect(body).not.toContain('id="login-form"');
  });

  const postForm = (path: string, fields: string[][], cookie?: string) =>
    fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(cookie),
      },
      body: new URLSearchParams(fields),
    });

  it('toggles registration passwords independently while preserving the form', async () => {
    const response = await postForm('/register/toggle-password', [
      ['customerForename', 'Ada'],
      ['password', 'Strong123!Ab'],
      ['confirmPassword', 'Strong123!Ab'],
      ['togglePassword', 'password'],
    ]);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(body).toContain('name="password" type="text"');
    expect(body).toContain('name="confirmPassword" type="password"');
    expect(body).toContain('value="Ada"');
    expect(body.match(/value="Strong123!Ab"/g)).toHaveLength(2);
    expect(body).toContain('name="visiblePasswords" value="password"');

    const secondResponse = await postForm('/register/toggle-password', [
      ['password', 'Strong123!Ab'],
      ['confirmPassword', 'Strong123!Ab'],
      ['visiblePasswords', 'password'],
      ['togglePassword', 'confirmPassword'],
    ]);
    const secondBody = await secondResponse.text();
    expect(secondBody).toContain('name="password" type="text"');
    expect(secondBody).toContain('name="confirmPassword" type="text"');
    expect(secondBody).toContain('name="visiblePasswords" value="password"');
    expect(secondBody).toContain(
      'name="visiblePasswords" value="confirmPassword"',
    );
  });

  it('shows the login password when the eye is clicked', async () => {
    const response = await postForm('/login/toggle-password', [
      ['email', 'person@example.com'],
      ['password', 'Secret123!'],
      ['togglePassword', 'password'],
    ]);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(body).toContain('name="password" type="text"');
    expect(body).toContain('value="Secret123!"');
    expect(body).toContain('value="person@example.com"');
    expect(body).toContain('aria-label="Hide password"');
    expect(body).toContain('name="visiblePasswords" value="password"');
  });

  it('hides the login password when the eye is clicked again', async () => {
    const response = await postForm('/login/toggle-password', [
      ['password', 'Secret123!'],
      ['visiblePasswords', 'password'],
      ['togglePassword', 'password'],
    ]);
    const body = await response.text();

    expect(body).toContain('name="password" type="password"');
    expect(body).toContain('aria-label="Show password"');
    expect(body).not.toContain('name="visiblePasswords"');
  });

  it('ignores toggles for fields that are not passwords', async () => {
    const response = await postForm('/login/toggle-password', [
      ['togglePassword', 'email'],
      ['visiblePasswords', 'email'],
    ]);
    const body = await response.text();

    expect(body).toContain('name="email" type="email"');
    expect(body).not.toContain('name="visiblePasswords"');
  });

  it('only shows the reset password field whose eye was clicked', async () => {
    const response = await postForm(
      '/reset_password/toggle-password',
      [
        ['newPassword', 'Strong123!Ab'],
        ['confirmPassword', 'Strong123?Ab'],
        ['togglePassword', 'confirmPassword'],
      ],
      resetLinkCookie(),
    );
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain('name="newPassword" type="password"');
    expect(body).toContain('name="confirmPassword" type="text"');
    expect(body).toContain('value="Strong123?Ab"');
    expect(body).toContain('value="person@example.com" readonly');
    expect(body).not.toContain('reset-token');
    expect(body).not.toContain('aria-invalid="true"');
  });

  it('serves the registration page', async () => {
    const response = await fetch(`${baseUrl}/register`);
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(body).toContain('id="registration-form"');
    expect(body).toContain('method="post" action="/register"');
    expect(body).not.toContain('/scripts/register.js');
    expect(body).toMatch(/<a href="\/">\s*Team Friendship\s*<\/a>/);
    expect(body).toContain('src="/images/Friendshop_logo.png"');
  });

  it('rejects registration when passwords do not match', async () => {
    const response = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(),
      },
      body: new URLSearchParams({
        password: 'password-one',
        confirmPassword: 'password-two',
      }),
    });

    expect(response.status).toBe(400);
    const body = await response.text();
    expect(body).toContain('Passwords do not match.');
    expect(body).toContain('aria-describedby="confirm-password-error"');
    expect(body.match(/Passwords do not match\./g)).toHaveLength(1);
  });

  it('preserves non-password fields when server-side validation fails', async () => {
    const response = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(),
      },
      body: new URLSearchParams({
        customerForename: 'Ada "Example"',
        customerEmail: 'ada@example.com',
        password: 'weakpassword!',
        confirmPassword: 'weakpassword!',
      }),
    });
    const body = await response.text();

    expect(response.status).toBe(400);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(body).toContain('value="Ada &quot;Example&quot;"');
    expect(body).toContain('value="ada@example.com"');
    expect(body).not.toContain('value="weakpassword!"');
    expect(
      body.match(/Password must contain at least one uppercase letter\./g),
    ).toHaveLength(1);
  });

  it.each([
    [
      'notsecure',
      'Password must be at least 12 characters long.',
      'Password must contain at least one uppercase letter.',
    ],
    [
      'weakpassword!',
      'Password must contain at least one uppercase letter.',
      'Password must contain at least one number.',
    ],
    [
      'WEAKPASSWORD123',
      'Password must contain at least one lowercase letter.',
      'Password must contain at least one special character.',
    ],
  ])(
    'rejects weak registration password %s',
    async (password, firstMessage, secondMessage) => {
      const response = await fetch(`${baseUrl}/register`, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          ...csrfHeaders(),
        },
        body: new URLSearchParams({
          password,
          confirmPassword: password,
        }),
      });
      const body = await response.text();

      expect(response.status).toBe(400);
      expect(body).toContain(firstMessage);
      expect(body).toContain(secondMessage);
      expect(body).not.toContain(`value="${password}"`);
    },
  );

  it('accepts a strong matching registration password through the backend', async () => {
    let backendBody: unknown;
    vi.stubGlobal(
      'fetch',
      async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input) === `${process.env.BACKEND_URL}/register`) {
          backendBody = JSON.parse(String(init?.body));
          return Response.json({ message: 'Account created successfully.' });
        }
        return nativeFetch(input, init);
      },
    );

    const response = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(),
      },
      body: new URLSearchParams({
        password: 'Strong123!Ab',
        confirmPassword: 'Strong123!Ab',
        visiblePasswords: 'password',
      }),
      redirect: 'manual',
    });

    expect(response.status).toBe(302);
    expect(backendBody).toEqual({
      password: 'Strong123!Ab',
      confirmPassword: 'Strong123!Ab',
    });
  });

  it('renders the backend registration failure with its status', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json(
          { message: 'Registration unavailable.' },
          { status: 429 },
        ),
      ),
    );
    const response = await nativeFetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(),
      },
      body: new URLSearchParams({
        password: 'Strong123!Ab',
        confirmPassword: 'Strong123!Ab',
      }),
    });

    expect(response.status).toBe(429);
    expect(await response.text()).toContain('Registration unavailable.');
  });

  it('renders a service-unavailable error when registration cannot reach the backend', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const response = await nativeFetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(),
      },
      body: new URLSearchParams({
        password: 'Strong123!Ab',
        confirmPassword: 'Strong123!Ab',
      }),
    });

    expect(response.status).toBe(503);
    expect(await response.text()).toContain(
      'Unable to reach the server. Please try again.',
    );
  });

  it('returns the backend status and generic message when registration fails', async () => {
    const response = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(),
      },
      body: new URLSearchParams({
        customerEmail: 'taken@example.com',
        password: 'Strong123!Ab',
        confirmPassword: 'Strong123!Ab',
      }),
    });

    expect(response.status).toBe(400);
    expect(await response.text()).toContain('Invalid email or password.');
  });

  it('returns a bad gateway status for a backend registration server error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        Response.json({ message: 'Registration failed.' }, { status: 500 }),
      ),
    );
    const response = await nativeFetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(),
      },
      body: new URLSearchParams({
        password: 'Strong123!Ab',
        confirmPassword: 'Strong123!Ab',
      }),
    });

    expect(response.status).toBe(502);
    expect(await response.text()).toContain('Registration failed.');
  });

  it('serves the forgot-password page and form', async () => {
    const pageResponse = await fetch(`${baseUrl}/forgot_password`);
    const pageBody = await pageResponse.text();

    expect(pageResponse.status).toBe(200);
    expect(pageBody).toContain('id="send-recovery-email"');
    expect(pageBody).toContain(
      '<form id="forgot-password-form" action="/forgot_password" method="post">',
    );
  });

  it('moves the emailed reset credentials out of the URL into an HttpOnly cookie', async () => {
    const response = await fetch(
      `${baseUrl}/reset_password?email=person%2Breset%40example.com&token=reset-token`,
      { redirect: 'manual' },
    );

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/reset_password');
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    const cookie = response.headers
      .getSetCookie()
      .find((header) => header.startsWith('__Host-reset-link='));
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=900');
    expect(cookie?.split(';')[0]).toBe(
      resetLinkCookie('person+reset@example.com', 'reset-token'),
    );
  });

  it('clears any saved link when an incomplete reset link is opened', async () => {
    const response = await fetch(
      `${baseUrl}/reset_password?email=person%40example.com`,
      { redirect: 'manual', headers: { cookie: resetLinkCookie() } },
    );

    expect(response.status).toBe(303);
    expect(response.headers.get('location')).toBe('/reset_password');
    expect(response.headers.getSetCookie().join(';')).toContain(
      '__Host-reset-link=;',
    );
  });

  it('renders the reset page from the saved link with a locked email and no token in the HTML', async () => {
    const response = await fetch(`${baseUrl}/reset_password`, {
      headers: {
        cookie: resetLinkCookie('person+reset@example.com', 'reset-token'),
      },
    });
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('referrer-policy')).toBe('no-referrer');
    expect(body).toContain('value="person+reset@example.com" readonly');
    expect(body).not.toContain('reset-token');
    expect(body).not.toContain('name="token"');
    expect(body).not.toContain('<script src="/scripts/reset-password-link.js"');
    expect(body).toContain('method="post" action="/reset_password"');
    expect(body).toContain('name="newPassword" type="password"');
    expect(body).toContain('name="confirmPassword" type="password"');
    expect(body).toContain('name="togglePassword" value="newPassword"');
    expect(body).toContain('name="togglePassword" value="confirmPassword"');
    expect(body).toContain('formaction="/reset_password/toggle-password"');
    expect(body).not.toContain('/scripts/password-validation.js');
    expect(body).not.toContain('aria-invalid="true"');
    expect(body).toContain('<script src="/scripts/theme.js"></script>');
  });

  it.each([
    ['no saved link', ''],
    ['a malformed saved link', '__Host-reset-link=not-valid'],
  ])('asks for a new reset link when there is %s', async (_name, cookie) => {
    const response = await fetch(`${baseUrl}/reset_password`, {
      headers: { cookie },
    });

    expect(response.status).toBe(200);
    expect(await response.text()).toContain(
      'This reset link is invalid or has expired. Request a new one.',
    );
  });

  const postResetPassword = (
    newPassword: string,
    confirmPassword: string,
    cookie = resetLinkCookie(),
  ) =>
    nativeFetch(`${baseUrl}/reset_password`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(cookie),
      },
      body: new URLSearchParams({ newPassword, confirmPassword }),
    });

  it.each([
    ['short1!', 'Password must be at least 12 characters long.'],
    ['nouppercase123!', 'Password must contain at least one uppercase letter.'],
    ['NOLOWERCASE123!', 'Password must contain at least one lowercase letter.'],
    ['NoNumbers!', 'Password must contain at least one number.'],
    ['NoSpecial123', 'Password must contain at least one special character.'],
  ])('rejects the reset password %s', async (password, message) => {
    const response = await postResetPassword(password, password);
    const body = await response.text();

    expect(response.status).toBe(400);
    expect(body).toContain(message);
    expect(body).toContain('aria-invalid="true"');
    expect(body).toContain('value="person@example.com" readonly');
    expect(body).not.toContain(`value="${password}"`);
  });

  it('rejects reset passwords that do not match', async () => {
    const response = await postResetPassword('Strong123!Ab', 'Different123!');
    const body = await response.text();

    expect(response.status).toBe(400);
    expect(body).toContain('Passwords do not match.');
    expect(body).toContain('aria-describedby="confirm-password-error"');
  });

  it('saves a valid matching reset password through the backend without login', async () => {
    let backendRequest: { url: string; init: RequestInit } | undefined;
    vi.stubGlobal(
      'fetch',
      async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        if (url === 'http://localhost:3000/reset-password') {
          backendRequest = { url, init: init ?? {} };
          return Response.json({ message: 'Password reset successfully.' });
        }
        return nativeFetch(input, init);
      },
    );

    const response = await nativeFetch(`${baseUrl}/reset_password`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(resetLinkCookie()),
      },
      body: new URLSearchParams({
        email: 'attacker@example.com',
        token: 'forged-token',
        newPassword: 'Strong123!Ab',
        confirmPassword: 'Strong123!Ab',
      }),
    });
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.getSetCookie().join(';')).toContain(
      '__Host-reset-link=;',
    );
    expect(body).not.toContain('aria-invalid="true"');
    expect(body).toContain('Password reset successfully.');
    expect(backendRequest?.url).toBe('http://localhost:3000/reset-password');
    expect(backendRequest?.init?.method).toBe('POST');
    expect(JSON.parse(String(backendRequest?.init?.body))).toEqual({
      email: 'person@example.com',
      token: 'reset-token',
      password: 'Strong123!Ab',
    });
  });

  it('does not contact the backend when there is no saved reset link', async () => {
    const backend = vi.fn();
    vi.stubGlobal('fetch', backend);

    const response = await postResetPassword(
      'Strong123!Ab',
      'Strong123!Ab',
      '',
    );

    expect(response.status).toBe(400);
    expect(await response.text()).toContain(
      'This reset link is invalid or has expired.',
    );
    expect(backend).not.toHaveBeenCalled();
  });

  it('shows backend reset errors instead of reporting success', async () => {
    vi.stubGlobal(
      'fetch',
      async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input) === 'http://localhost:3000/reset-password') {
          return Response.json(
            { error: 'Invalid or expired reset link' },
            { status: 400 },
          );
        }
        return nativeFetch(input, init);
      },
    );

    const response = await postResetPassword('Strong123!Ab', 'Strong123!Ab');
    const body = await response.text();

    expect(response.status).toBe(400);
    expect(body).toContain('Invalid or expired reset link');
    expect(body).not.toContain('Password reset successfully.');
  });

  it('does not send password visibility fields to the login backend', async () => {
    let backendBody: unknown;
    vi.stubGlobal(
      'fetch',
      async (input: string | URL | Request, init?: RequestInit) => {
        if (String(input) === `${process.env.BACKEND_URL}/login`) {
          backendBody = JSON.parse(String(init?.body));
          return Response.json({ message: 'Login successful' });
        }
        return nativeFetch(input, init);
      },
    );

    await fetch(`${baseUrl}/login`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(),
      },
      body: new URLSearchParams({
        email: 'person@example.com',
        password: 'Secret123!',
        visiblePasswords: 'password',
      }),
      redirect: 'manual',
    });

    expect(backendBody).toEqual({
      email: 'person@example.com',
      password: 'Secret123!',
    });
  });

  it('escapes the reset email supplied in the link', async () => {
    const response = await fetch(`${baseUrl}/reset_password`, {
      headers: {
        cookie: resetLinkCookie('"><script>alert(1)</script>', 'reset-token'),
      },
    });
    expect(response.status).toBe(200);
    expect(await response.text()).not.toContain(
      'value=""><script>alert(1)</script>',
    );
  });

  it('redirects to the forgot-password page when the email is missing', async () => {
    const response = await fetch(`${baseUrl}/forgot_password`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        ...csrfHeaders(),
      },
      body: '',
      redirect: 'manual',
    });

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toContain(
      'error=Please%20enter%20a%20valid%20email%20address.',
    );
  });

  it('serves the basket page when logged in', async () => {
    const response = await fetch(`${baseUrl}/basket`, {
      headers: { cookie: LOGGED_IN },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(await response.text()).toContain('id="basket-title"');
  });

  it.each(['/basket', '/checkout', '/order_history'])(
    'redirects %s to login when logged out',
    async (path) => {
      const response = await fetch(`${baseUrl}${path}`, { redirect: 'manual' });

      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe(
        `/login?returnTo=${encodeURIComponent(path)}`,
      );
    },
  );

  it.each(['/home', '/product_browse', '/forgot_password'])(
    'serves the page at %s',
    async (path) => {
      const response = await fetch(`${baseUrl}${path}`);

      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toContain('text/html');
    },
  );

  it('serves the stylesheet at the linked path', async () => {
    const response = await fetch(`${baseUrl}/styles/ecommerce.css`);

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/css');
    expect(await response.text()).toContain('#registration-status');
  });

  it('reports a healthy service with uptime', async () => {
    const response = await fetch(`${baseUrl}/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      status: 'ok',
      uptime: expect.any(Number),
    });
  });

  it('returns 404 for unknown routes', async () => {
    const response = await fetch(`${baseUrl}/not-found`);

    expect(response.status).toBe(404);
    await response.text();
  });

  it('serves the checkout page when logged in', async () => {
    const response = await fetch(`${baseUrl}/checkout`, {
      headers: { cookie: LOGGED_IN },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(await response.text()).toContain('id="checkout-title"');
  });

  it('serves the order history page when logged in', async () => {
    const response = await fetch(`${baseUrl}/order_history`, {
      headers: { cookie: LOGGED_IN },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/html');
    expect(await response.text()).toContain('id="order-history-title"');
  });

  it.each([
    '/home',
    '/basket',
    '/checkout',
    '/register',
    '/product_browse',
    '/forgot_password',
    '/order_history',
    '/login',
  ])('renders the sidebar navigation on %s', async (path) => {
    const response = await fetch(`${baseUrl}${path}`, {
      headers: { cookie: LOGGED_IN },
    });
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).toContain('id="sidebar-toggle"');
    expect(body).toContain(
      '<label for="sidebar-toggle" class="sidebar-toggle">',
    );

    const nav = body.match(/<nav id="sidebar-nav"[\s\S]*?<\/nav>/)?.[0] ?? '';
    const navHrefs = [...nav.matchAll(/href="([^"]+)"/g)].map(
      ([, href]) => href,
    );
    expect(navHrefs).toEqual([
      '/home',
      '/product_browse',
      '/basket',
      '/order_history',
    ]);
    expect(nav).toMatch(
      /<ul class="sidebar-links sidebar-links-bottom">\s*<li>\s*<form method="post" action="\/logout">/,
    );

    if (navHrefs.includes(path)) {
      expect(nav).toContain(
        `<a href="${path}" class="active" aria-current="page">`,
      );
    } else {
      expect(nav).not.toContain('class="active"');
    }
  });

  it('shows the login link instead of logout when logged out', async () => {
    const response = await fetch(`${baseUrl}/home`);
    const nav =
      (await response.text()).match(
        /<nav id="sidebar-nav"[\s\S]*?<\/nav>/,
      )?.[0] ?? '';

    expect(nav).toMatch(
      /<ul class="sidebar-links sidebar-links-bottom">\s*<li>\s*<a href="\/login"/,
    );
    expect(nav).not.toContain('action="/logout"');
  });
});

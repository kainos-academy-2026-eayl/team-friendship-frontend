import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const script = readFileSync('public/scripts/reset-password-link.js', 'utf8');

function runLink(hash: string, search = '') {
  const email = { value: 'legacy@example.com' };
  const token = { value: 'legacy-token' };
  const status = { textContent: '' };
  const events = new Map<string, () => void>();
  const state = { page: 1 };
  const replaceState = vi.fn();

  runInNewContext(script, {
    URLSearchParams,
    window: {
      location: { hash, search, pathname: '/reset_password' },
      history: { state, replaceState },
    },
    document: {
      addEventListener: (event: string, callback: () => void) =>
        events.set(event, callback),
      getElementById: (id: string) => (id === 'reset-email' ? email : status),
      querySelector: () => token,
    },
  });

  return { email, token, status, events, state, replaceState };
}

describe('password reset link', () => {
  it('removes fragment credentials before populating the form', () => {
    const page = runLink('#email=person%2Breset%40example.com&token=abc123');

    expect(page.replaceState).toHaveBeenCalledWith(
      page.state,
      '',
      '/reset_password',
    );
    expect(page.email.value).toBe('legacy@example.com');
    page.events.get('DOMContentLoaded')?.();
    expect(page.email.value).toBe('person+reset@example.com');
    expect(page.token.value).toBe('abc123');
  });

  it('cleans legacy query credentials without discarding the form values', () => {
    const page = runLink('', '?email=old%40example.com&token=old&other=keep');

    expect(page.replaceState).toHaveBeenCalledWith(
      page.state,
      '',
      '/reset_password?other=keep',
    );
    expect(page.token.value).toBe('legacy-token');
  });

  it('clears form credentials and reports an incomplete fragment', () => {
    const page = runLink('#email=person%40example.com');

    page.events.get('DOMContentLoaded')?.();
    expect(page.email.value).toBe('');
    expect(page.token.value).toBe('');
    expect(page.status.textContent).toContain('invalid or has expired');
  });

  it('leaves normal form responses alone', () => {
    const page = runLink('');

    expect(page.replaceState).not.toHaveBeenCalled();
    expect(page.events.size).toBe(0);
  });
});

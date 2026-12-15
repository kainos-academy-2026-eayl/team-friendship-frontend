import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const CSRF_FIELD = '_csrf';
export const CSRF_HEADER = 'x-csrf-token';
const MIN_SECRET_LENGTH = 32;
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const isProduction = (): boolean => process.env.NODE_ENV === 'production';

// The __Host- prefix stops sibling subdomains from planting their own token cookie.
export function csrfCookieName(): string {
  return isProduction() ? '__Host-csrf' : 'csrf_token';
}

export function requireCsrfSecret(): string {
  const secret = process.env.CSRF_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `CSRF_SECRET environment variable must be set to at least ${MIN_SECRET_LENGTH} characters`,
    );
  }
  return secret;
}

function sign(secret: string, nonce: string): string {
  return createHmac('sha256', secret).update(nonce).digest('base64url');
}

export function createCsrfToken(secret: string): string {
  const nonce = randomBytes(32).toString('base64url');
  return `${nonce}.${sign(secret, nonce)}`;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// Signed so an attacker who can write cookies still cannot mint a token the server accepts.
function isSignedToken(secret: string, token: unknown): token is string {
  if (typeof token !== 'string') {
    return false;
  }
  const [nonce, signature, ...rest] = token.split('.');
  return (
    rest.length === 0 &&
    !!nonce &&
    !!signature &&
    safeEqual(signature, sign(secret, nonce))
  );
}

function submittedToken(req: Request): unknown {
  const header = req.get(CSRF_HEADER);
  if (header) {
    return header;
  }
  const body: unknown = req.body;
  return body && typeof body === 'object' && CSRF_FIELD in body
    ? (body as Record<string, unknown>)[CSRF_FIELD]
    : undefined;
}

export function csrfProtection(secret: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const cookieName = csrfCookieName();
    const cookieToken: unknown = req.cookies?.[cookieName];
    const hasValidCookie = isSignedToken(secret, cookieToken);
    const token = hasValidCookie ? cookieToken : createCsrfToken(secret);

    if (!hasValidCookie) {
      res.cookie(cookieName, token, {
        httpOnly: true,
        secure: isProduction(),
        sameSite: 'lax',
        path: '/',
      });
    }
    res.locals.csrfToken = token;

    if (SAFE_METHODS.has(req.method)) {
      next();
      return;
    }

    const submitted = submittedToken(req);
    if (req.body && typeof req.body === 'object') {
      // Controllers forward form bodies to the backend, which must never see the token.
      delete (req.body as Record<string, unknown>)[CSRF_FIELD];
    }
    if (
      !hasValidCookie ||
      typeof submitted !== 'string' ||
      !safeEqual(submitted, token)
    ) {
      res.status(403).type('text/plain').send('Invalid or missing CSRF token');
      return;
    }
    next();
  };
}

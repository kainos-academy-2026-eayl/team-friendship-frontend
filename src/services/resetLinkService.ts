import type { Request, Response } from 'express';

// The __Host- prefix (which requires Secure and Path=/) stops sibling subdomains planting this cookie.
export const RESET_LINK_COOKIE = '__Host-reset-link';
const RESET_LINK_MAX_AGE_MS = 15 * 60 * 1000;
const MAX_EMAIL_LENGTH = 254;
const MAX_TOKEN_LENGTH = 512;

export interface ResetLink {
  email: string;
  token: string;
}

function isValidLink(value: unknown): value is ResetLink {
  if (!value || typeof value !== 'object') return false;
  const { email, token } = value as Record<string, unknown>;
  return (
    typeof email === 'string' &&
    typeof token === 'string' &&
    email.length > 0 &&
    token.length > 0 &&
    email.length <= MAX_EMAIL_LENGTH &&
    token.length <= MAX_TOKEN_LENGTH
  );
}

export function encodeResetLink(link: ResetLink): string {
  return Buffer.from(
    JSON.stringify({ email: link.email, token: link.token }),
  ).toString('base64url');
}

export function readResetLink(req: Request): ResetLink | undefined {
  const raw: unknown = req.cookies?.[RESET_LINK_COOKIE];
  if (typeof raw !== 'string') return undefined;
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(raw, 'base64url').toString('utf8'),
    );
    return isValidLink(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

// HttpOnly keeps the token away from page scripts; it is never rendered into the HTML.
export function saveResetLink(res: Response, link: ResetLink): void {
  res.cookie(RESET_LINK_COOKIE, encodeResetLink(link), {
    httpOnly: true,
    secure: true,
    // Lax so the cookie survives the redirect that follows opening the emailed link.
    sameSite: 'lax',
    path: '/',
    maxAge: RESET_LINK_MAX_AGE_MS,
  });
}

export function clearResetLink(res: Response): void {
  res.clearCookie(RESET_LINK_COOKIE, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
  });
}

export function linkFromQuery(query: Request['query']): ResetLink | undefined {
  const link = { email: query.email, token: query.token };
  return isValidLink(link) ? link : undefined;
}

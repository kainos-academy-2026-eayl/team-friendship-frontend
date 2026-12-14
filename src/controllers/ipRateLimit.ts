import { isIP } from 'node:net';
import type { Request, Response } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';
import type { IpAttemptLimiter } from '../services/ipAttemptLimiter';

export function checkIpRateLimit(
  req: Request,
  res: Response,
  endpoint: string,
  limiter: IpAttemptLimiter,
  azureIngress: boolean,
): boolean {
  const ip = azureIngress
    ? req.get('x-forwarded-for')?.split(',').at(-1)?.trim()
    : req.socket.remoteAddress;

  if (!ip || ip.includes('%') || !isIP(ip)) {
    console.error('Unable to determine client IP for rate limiting', {
      endpoint,
    });
    res.status(503).type('text/plain').send('Service temporarily unavailable.');
    return false;
  }

  const result = limiter.consume(ipKeyGenerator(ip));
  const resetSeconds = Math.max(
    0,
    Math.ceil((result.resetAt - Date.now()) / 1000),
  );
  const windowSeconds = Math.ceil(limiter.windowMs / 1000);
  res.set(
    'RateLimit',
    `limit=${limiter.limit}, remaining=${result.remaining}, reset=${resetSeconds}`,
  );
  res.set('RateLimit-Policy', `${limiter.limit};w=${windowSeconds}`);

  if (!result.allowed) {
    console.warn('IP rate limit exceeded', { endpoint });
    res
      .set('Retry-After', String(result.retryAfterSeconds))
      .status(429)
      .type('text/plain')
      .send('Too many requests. Please try again later.');
    return false;
  }

  return true;
}

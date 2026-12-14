import { isIP } from 'node:net';
import type { RequestHandler } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

export function ipRateLimit(
  limit: number,
  azureIngress: boolean,
): RequestHandler {
  const limiter = rateLimit({
    windowMs: 60_000,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (_req, res) => String(res.locals.rateLimitIpKey),
    handler: (req, res) => {
      console.warn('IP rate limit exceeded', { endpoint: req.path });
      res
        .status(429)
        .type('text/plain')
        .send('Too many requests. Please try again later.');
    },
  });

  return (req, res, next) => {
    const ip = azureIngress
      ? req.get('x-forwarded-for')?.split(',').at(-1)?.trim()
      : req.socket.remoteAddress;

    if (!ip || ip.includes('%') || !isIP(ip)) {
      console.error('Unable to determine client IP for rate limiting', {
        endpoint: req.path,
      });
      res
        .status(503)
        .type('text/plain')
        .send('Service temporarily unavailable.');
      return;
    }

    res.locals.rateLimitIpKey = ipKeyGenerator(ip);
    return limiter(req, res, next);
  };
}

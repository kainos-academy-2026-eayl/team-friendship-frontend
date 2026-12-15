import { type Request, type Response, Router } from 'express';
import type { RegistrationData } from '../models/registerModel';
import { IpAttemptLimiter } from '../services/ipAttemptLimiter';
import { passwordsMatch, register } from '../services/registerService';
import registerPage from '../views/pages/register/register_page';
import { checkIpRateLimit } from './ipRateLimit';

export function createRegisterController(azureIngress: boolean): Router {
  const router = Router();
  const limiter = new IpAttemptLimiter(5, 60_000);

  router.get('/', (req: Request, res: Response) => {
    const error =
      typeof req.query.error === 'string' ? req.query.error : undefined;
    const success =
      typeof req.query.success === 'string' ? req.query.success : undefined;
    res.render('register/register', { page: registerPage, error, success });
  });

  router.post('/', async (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, '/register', limiter, azureIngress)) return;

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const data = Object.fromEntries(
      Object.entries(body).filter(([, value]) => typeof value === 'string'),
    ) as RegistrationData;

    if (!passwordsMatch(data)) {
      res.status(400).render('register/register', {
        page: registerPage,
        passwordError: 'Passwords do not match.',
      });
      return;
    }

    const result = await register(
      process.env.BACKEND_URL ?? 'http://localhost:3000',
      data,
    );

    if (!result.ok) {
      res.status(result.status).render('register/register', {
        page: registerPage,
        error: result.message,
      });
      return;
    }

    res.redirect(`/login?success=${encodeURIComponent(result.message)}`);
  });

  return router;
}

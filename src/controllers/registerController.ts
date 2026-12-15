import { type Request, type Response, Router } from 'express';
import type { RegistrationData } from '../models/registerModel';
import { IpAttemptLimiter } from '../services/ipAttemptLimiter';
import {
  applyPasswordState,
  getPasswordState,
  isPasswordVisibilityField,
} from '../services/passwordVisibilityService';
import {
  passwordsMatch,
  register,
  validateRegistrationPassword,
} from '../services/registerService';
import registerPage from '../views/pages/register/register_page';
import { checkIpRateLimit } from './ipRateLimit';

const fieldNames = registerPage.fields.map((field) => field.name);
const passwordFieldNames = registerPage.fields
  .filter((field) => field.type === 'password')
  .map((field) => field.name);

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

  router.post('/toggle-password', (req: Request, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const state = getPasswordState(body, fieldNames, passwordFieldNames);

    res.set('Cache-Control', 'no-store');
    res.render('register/register', {
      page: {
        ...registerPage,
        fields: applyPasswordState(registerPage.fields, state),
      },
      values: state.values,
    });
  });

  router.post('/', async (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, '/register', limiter, azureIngress)) return;

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const data = Object.fromEntries(
      Object.entries(body).filter(
        ([key, value]) =>
          typeof value === 'string' && !isPasswordVisibilityField(key),
      ),
    ) as RegistrationData;
    const values = Object.fromEntries(
      Object.entries(data).filter(
        ([key]) => key !== 'password' && key !== 'confirmPassword',
      ),
    );

    if (!passwordsMatch(data)) {
      res.set('Cache-Control', 'no-store');
      res.status(400).render('register/register', {
        page: registerPage,
        values,
        confirmPasswordError: 'Passwords do not match.',
      });
      return;
    }

    const passwordErrors = validateRegistrationPassword(data.password ?? '');
    if (passwordErrors.length > 0) {
      res.set('Cache-Control', 'no-store');
      res.status(400).render('register/register', {
        page: registerPage,
        values,
        passwordError: passwordErrors.join(' '),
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
        values,
        error: result.message,
      });
      return;
    }

    res.redirect(`/login?success=${encodeURIComponent(result.message)}`);
  });

  return router;
}

import { type Request, type Response, Router } from 'express';
import { IpAttemptLimiter } from '../services/ipAttemptLimiter';
import { getPasswordState } from '../services/passwordVisibilityService';
import {
  getResetPasswordPage,
  hasResetPasswordErrors,
  resetPasswordFieldNames,
  validateResetPassword,
} from '../services/resetPasswordService';
import { checkIpRateLimit } from './ipRateLimit';

const apiUrl = process.env.BACKEND_URL ?? 'http://localhost:3000';

const asString = (value: unknown) => (typeof value === 'string' ? value : '');

export function createResetPasswordController(azureIngress: boolean): Router {
  const router = Router();
  const limiter = new IpAttemptLimiter(5, 60_000);

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });

  router.get('/', (req: Request, res: Response) => {
    const email = asString(req.query.email);
    const token = asString(req.query.token);
    res.render(
      'forget_password/reset_password',
      getResetPasswordPage(email, token),
    );
  });

  router.post('/toggle-password', (req: Request, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const passwordState = getPasswordState(
      body,
      resetPasswordFieldNames,
      resetPasswordFieldNames,
    );

    res.set('Cache-Control', 'no-store');
    res.render(
      'forget_password/reset_password',
      getResetPasswordPage(
        asString(body.email),
        asString(body.token),
        {},
        passwordState,
      ),
    );
  });

  router.post('/', async (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, '/reset_password', limiter, azureIngress)) {
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const email = asString(body.email);
    const token = asString(body.token);
    const newPassword = asString(body.newPassword);
    const errors = validateResetPassword(
      newPassword,
      asString(body.confirmPassword),
    );

    if (hasResetPasswordErrors(errors)) {
      res
        .status(400)
        .render(
          'forget_password/reset_password',
          getResetPasswordPage(email, token, errors),
        );
      return;
    }

    if (!token) {
      res.status(400).render('forget_password/reset_password', {
        ...getResetPasswordPage(email),
        message:
          'This reset link is invalid or has expired. Request a new one.',
      });
      return;
    }

    try {
      const response = await fetch(`${apiUrl}/reset-password`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, token, password: newPassword }),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        res.status(response.status).render('forget_password/reset_password', {
          ...getResetPasswordPage(email, token),
          message:
            (typeof result.error === 'string' && result.error) ||
            (typeof result.message === 'string' && result.message) ||
            'Could not reset your password. Please try again.',
        });
        return;
      }

      res.render('forget_password/reset_password', {
        ...getResetPasswordPage(email),
        message:
          result.message ?? 'Password reset successfully. You can now log in.',
      });
    } catch (error) {
      console.error('Failed to send the password reset request.', error);
      res.status(502).render('forget_password/reset_password', {
        ...getResetPasswordPage(email, token),
        message:
          'Unable to reach the password reset service. Please try again.',
      });
    }
  });

  return router;
}

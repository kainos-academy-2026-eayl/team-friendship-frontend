import { type Request, type Response, Router } from 'express';
import { IpAttemptLimiter } from '../services/ipAttemptLimiter';
import { getPasswordState } from '../services/passwordVisibilityService';
import {
  clearResetLink,
  linkFromQuery,
  readResetLink,
  saveResetLink,
} from '../services/resetLinkService';
import {
  getResetPasswordPage,
  hasResetPasswordErrors,
  resetPasswordFieldNames,
  validateResetPassword,
} from '../services/resetPasswordService';
import { checkIpRateLimit } from './ipRateLimit';

const apiUrl = process.env.BACKEND_URL ?? 'http://localhost:3000';

const asString = (value: unknown) => (typeof value === 'string' ? value : '');

const INVALID_LINK_MESSAGE =
  'This reset link is invalid or has expired. Request a new one.';

export function createResetPasswordController(azureIngress: boolean): Router {
  const router = Router();
  const limiter = new IpAttemptLimiter(5, 60_000);

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    res.set('Referrer-Policy', 'no-referrer');
    next();
  });

  router.get('/', (req: Request, res: Response) => {
    // Move the emailed credentials out of the URL so they don't stay in history or logs.
    if ('email' in req.query || 'token' in req.query) {
      const link = linkFromQuery(req.query);
      if (link) {
        saveResetLink(res, link);
      } else {
        clearResetLink(res);
      }
      res.redirect(303, '/reset_password');
      return;
    }

    const link = readResetLink(req);
    res.render('forget_password/reset_password', {
      ...getResetPasswordPage(link?.email ?? ''),
      ...(link ? {} : { message: INVALID_LINK_MESSAGE }),
    });
  });

  router.post('/toggle-password', (req: Request, res: Response) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const passwordState = getPasswordState(
      body,
      resetPasswordFieldNames,
      resetPasswordFieldNames,
    );

    res.render(
      'forget_password/reset_password',
      getResetPasswordPage(readResetLink(req)?.email ?? '', {}, passwordState),
    );
  });

  router.post('/', async (req: Request, res: Response) => {
    if (!checkIpRateLimit(req, res, '/reset_password', limiter, azureIngress)) {
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    // The account comes only from the emailed link, never from editable form fields.
    const link = readResetLink(req);
    const email = link?.email ?? '';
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
          getResetPasswordPage(email, errors),
        );
      return;
    }

    if (!link) {
      res.status(400).render('forget_password/reset_password', {
        ...getResetPasswordPage(email),
        message: INVALID_LINK_MESSAGE,
      });
      return;
    }

    try {
      const response = await fetch(`${apiUrl}/reset-password`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email: link.email,
          token: link.token,
          password: newPassword,
        }),
      });
      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        res.status(response.status).render('forget_password/reset_password', {
          ...getResetPasswordPage(email),
          message:
            (typeof result.error === 'string' && result.error) ||
            (typeof result.message === 'string' && result.message) ||
            'Could not reset your password. Please try again.',
        });
        return;
      }

      // Reset tokens are single-use, so forget it once the backend accepts it.
      clearResetLink(res);
      res.render('forget_password/reset_password', {
        ...getResetPasswordPage(email),
        message:
          result.message ?? 'Password reset successfully. You can now log in.',
      });
    } catch (error) {
      console.error('Failed to send the password reset request.', error);
      res.status(502).render('forget_password/reset_password', {
        ...getResetPasswordPage(email),
        message:
          'Unable to reach the password reset service. Please try again.',
      });
    }
  });

  return router;
}

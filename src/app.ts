import { resolve } from 'node:path';
import cookieParser from 'cookie-parser';
import express, { type Express, type Request, type Response } from 'express';
import nunjucks from 'nunjucks';
import adminController from './controllers/adminController';
import basketController from './controllers/basketController';
import checkoutController from './controllers/checkoutController';
import {
  csrfProtection,
  requireCsrfSecret,
} from './controllers/csrfProtection';
import customerDetailsController from './controllers/customerDetailsController';
import { createForgotPasswordController } from './controllers/forgot-password-controller';
import homeController from './controllers/homeController';
import loginController from './controllers/loginController';
import logoutController from './controllers/logoutController';
import orderConfirmationController from './controllers/orderConfirmationController';
import orderHistoryController from './controllers/orderHistoryController';
import { requireSameOrigin } from './controllers/originGuard';
import productController from './controllers/productController';
import productDisplayController from './controllers/productDisplayController';
import { createRegisterController } from './controllers/registerController';
import { createResetPasswordController } from './controllers/resetPasswordController';
import { loadSession, requireLogin } from './controllers/sessionController';
import { getBasket } from './services/basketService';
import { capitaliseName } from './utils/name';
import registerPage from './views/pages/register/register_page';
import sidebarNavigation from './views/partials/sidebar_navigation';

export function createApp(): Express {
  const app = express();
  const csrfSecret = requireCsrfSecret();
  const viewsDirectory = resolve(process.cwd(), 'src/views');

  const templates = nunjucks.configure(
    [resolve(viewsDirectory, 'pages'), viewsDirectory],
    {
      autoescape: true,
      express: app,
    },
  );
  templates.addFilter('capitaliseName', capitaliseName);

  app.set('view engine', 'njk');

  const azureIngress = Boolean(process.env.CONTAINER_APP_NAME);
  const registerController = createRegisterController(azureIngress);
  const forgotPasswordController = createForgotPasswordController(azureIngress);
  const resetPasswordController = createResetPasswordController(azureIngress);

  app.use(express.static(resolve(process.cwd(), 'public')));
  app.use(cookieParser());
  app.use(express.urlencoded({ extended: false }));
  app.use(requireSameOrigin);
  app.use(csrfProtection(csrfSecret));
  // Before loadSession so logout revokes the existing refresh token instead of rotating it first.
  app.use('/logout', logoutController);
  app.use(loadSession);

  app.use(async (req, res, next) => {
    if (
      req.path !== '/health' &&
      res.locals.customerId &&
      !res.locals.isAdmin
    ) {
      const basket = await getBasket(
        res.locals.accessToken,
        res.locals.customerId,
      );
      res.locals.basketResult = basket;
      res.locals.basketCount = basket.ok
        ? basket.basket.reduce((count, item) => count + item.quantity, 0)
        : undefined;
      res.locals.basketCountUnavailable = !basket.ok;
    }
    next();
  });

  app.use((req, res, next) => {
    res.locals.navigation = sidebarNavigation;
    res.locals.currentPath = req.path;
    next();
  });

  app.use('/login', loginController);
  app.use('/my_details', customerDetailsController);
  app.use('/admin', adminController);
  app.use('/register', registerController);
  app.use('/products', productDisplayController);

  app.get('/', (_req, res) => {
    res.redirect('/home');
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  app.use('/home', homeController);

  app.use('/basket', basketController);

  app.use('/checkout', requireLogin, checkoutController);

  app.get('/register', (_req: Request, res: Response) => {
    res.render('register/register', { page: registerPage });
  });

  app.use('/product_browse', productController);

  app.use('/forgot_password', forgotPasswordController);

  app.use('/reset_password', resetPasswordController);

  app.use('/order_history', requireLogin, orderHistoryController);
  app.use('/order_confirmation', orderConfirmationController);

  return app;
}

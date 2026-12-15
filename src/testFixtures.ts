import {
  CSRF_COOKIE,
  CSRF_HEADER,
  createCsrfToken,
  requireCsrfSecret,
} from './controllers/csrfProtection';
import {
  encodeResetLink,
  RESET_LINK_COOKIE,
} from './services/resetLinkService';

// Backend-shaped sample products used by HTTP tests.
export const checkoutProducts = [
  {
    productID: 4,
    productName: 'Furby',
    productDescription: 'Interactive electronic toy',
    productCategory: 'Toys',
    productPrice: 99.99,
    productImage: 'furby.webp',
    productStock: 10,
  },
  {
    productID: 12,
    productName: 'Catan',
    productDescription: 'Popular strategy board game',
    productCategory: 'Board Games',
    productPrice: 39.99,
    productImage: 'catan.webp',
    productStock: 15,
  },
];

// A valid CSRF cookie/header pair for HTTP tests that submit forms directly.
export function csrfHeaders(cookie?: string): Record<string, string> {
  const token = createCsrfToken(requireCsrfSecret());
  const csrfCookie = `${CSRF_COOKIE}=${token}`;
  return {
    cookie: cookie ? `${cookie}; ${csrfCookie}` : csrfCookie,
    [CSRF_HEADER]: token,
  };
}

// A saved reset-link cookie, as set after opening an emailed password reset link.
export function resetLinkCookie(
  email = 'person@example.com',
  token = 'reset-token',
): string {
  return `${RESET_LINK_COOKIE}=${encodeResetLink({ email, token })}`;
}

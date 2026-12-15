import {
  CSRF_HEADER,
  createCsrfToken,
  csrfCookieName,
  requireCsrfSecret,
} from './controllers/csrfProtection';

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
  const csrfCookie = `${csrfCookieName()}=${token}`;
  return {
    cookie: cookie ? `${cookie}; ${csrfCookie}` : csrfCookie,
    [CSRF_HEADER]: token,
  };
}

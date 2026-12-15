# Team Friendship Frontend

## Registration and password reset limits

The frontend limits POST requests per client IP in separate one-minute windows:
five for `/register`, three for `/forgot_password`, and five for
`/reset_password`. Excess requests return HTTP 429 with `Retry-After`, and the
event is logged without the IP or account details. Backend email-based limits
remain independent.

On Azure Container Apps, detected through its built-in `CONTAINER_APP_NAME`,
the frontend uses only the rightmost `X-Forwarded-For` address supplied by
Container Apps ingress. A missing or invalid address results in HTTP 503 rather
than trusting another header or disabling the limit. Outside Azure, it ignores
forwarded headers and uses the direct connection's IP. This assumes all Azure
traffic reaches the application through Container Apps ingress; if a different
proxy is added, its trust and client-IP handling must be reviewed.

The in-memory counters are per frontend instance and reset on restart. Other
applications in the Container Apps environment can call the internal backend
directly, bypassing frontend IP limits. Shared storage and additional internal
access controls are needed if those cases must be protected.

## Basket and checkout

Basket quantity and removal controls use `public/scripts/basket.js` to submit
in the background and update the basket, totals, stock controls and header count
without navigating or reloading. Updates are serialized to prevent double submits;
failures are displayed explicitly. Without JavaScript, ordinary form navigation
remains available.

The shared header links to the basket and counts individual units (not distinct
products) from the signed-in customer's saved basket. A `?` indicates an unavailable
count rather than incorrectly showing an empty basket. Product quantity selection
uses only minus/plus buttons, with no editable input. With JavaScript enabled,
`public/scripts/product-quantity.js` updates the selection in place using the
server's current stock check, without reloading or adding anything. Requests are
serialized and Add To Basket is temporarily disabled while a selection is pending.
Failures are shown explicitly; without JavaScript, the normal form navigation
still works. Adding to the basket retains its redirect to Browse Products.
Stock messaging distinguishes total
stock from units already in the basket and the remaining number that can be added.
Browse cards label products with zero database stock as **Out of Stock** and
replace their details link with a disabled button. Restocked products regain
their link when the browse page is loaded again.

The product-detail quantity field submits a positive whole-number quantity to
the add-to-basket endpoint. Successful additions return to Browse Products;
failed requests display an error instead of redirecting as successful.
The basket's Checkout link opens `/checkout` when the basket is available and
nonempty. Checkout displays the signed-in customer's basket and reloads it
before submitting the order, using those product IDs and quantities rather than
sample items or values supplied by the browser. Repeated product rows are
combined into one order line. Empty or unavailable baskets cannot be ordered.

Stock comes from the Product table. Product details limit additions to current
stock minus the quantity already in the customer's basket. The basket includes
decrease/increase controls; the increase arrow is disabled and grey at the stock
limit. Compact minus/plus buttons adjust quantities, and the bin button removes
the entire basket item through the authenticated `DELETE /basket/:basketID` endpoint.
The stock limit includes all rows for the same product. Reductions are still
allowed if stock has fallen below the basket quantity. Backend basket writes
lock the product row and recheck the total inside a database transaction, so
stale pages and concurrent additions cannot bypass the limit. Basket writes use
the authenticated customer and reject access to another customer's items.
`PUT /basket/:basketID` accepts either `{ "change": 1 }` / `{ "change": -1 }`
or a positive absolute `{ "quantity": 2 }`. Basket contents do not reserve stock;
order placement still checks stock. Restart both services for these changes.

## Order confirmation

`/order_confirmation/:id` renders a saved order in Nunjucks, using the
authenticated backend `GET /orders/:id` endpoint. It checks that the returned
order belongs to the session customer and matches the requested reference.
It shows the saved status, creation date and item quantities, not a payment
success claim. Historical prices are not available in the order schema, so this
page does not present current product prices as the amount paid.

Checkout redirects to `/order_confirmation/<orderID>` only after
the backend successfully creates the order. Failed submissions stay on checkout
and show an error. The confirmation GET never creates
an order, so refreshing it cannot place another order.

## Payment records

Checkout sends the validated card number and expiry date with the order. The
backend encrypts them before saving and records a unique payment reference
(e.g. `PAY-1A2B3C4D5E6F7A8B`) for the order. The CVV is only checked by the
form; it is never sent to the backend or stored. Card details are never echoed
back into the checkout page.

The order confirmation and order history pages show the payment reference and
the card number masked to its last four digits (`************1234`, read by
screen readers as "Card ending 1234"). The backend only ever returns the last
four digits. Orders placed before payment records existed show no payment
details.
Registration and password reset use native browser validation for password
length and strength, with server-side validation as a fallback. Password
confirmation mismatches are reported after submission. The password visibility
controls submit the form to the frontend to show or hide each field; those
responses use `Cache-Control: no-store`.
## Colour theme

The sidebar's **Dark mode** switch applies to all pages, including admin and
authentication pages. The shared layout loads `public/scripts/theme.js` before
the stylesheet to restore the saved theme without a light-theme flash.
The browser stores the choice under `friendshop-theme` in localStorage. Until a
choice is saved, the theme follows the device's colour preference. Open tabs
synchronise preference changes. If storage is blocked, the switch still works
on the current page and displays a warning that the preference cannot be saved.
Shared CSS colour variables cover surfaces, forms, navigation, buttons and
semantic alerts. Product images are not inverted. Theme settings are local to
the browser, not the user's account or other devices.
## Customer details

Signed-in customers can open `/my_details` by clicking their profile icon/name
in the header or the light-grey profile button in the sidebar. The Nunjucks page shows the
first name, surname, email, phone, address and postcode from the Customer table.
The customer ID is used internally and is not displayed.
The backend's authenticated `GET /customers/me` uses the verified customer
principal, not a URL/cookie/form customer ID, and explicitly excludes password
hashes. Staff accounts cannot use this customer-only endpoint. Both the API and
page use `Cache-Control: no-store`; values are HTML-escaped. Restart both
services after deploying the new endpoint and page.

**Edit details** opens `/my_details/edit`. Customers can edit their names,
email, phone, address and postcode; the customer ID cannot be changed.
Saving requires the current password, verified using Argon2 on the backend's
authenticated `PATCH /customers/me`. Password attempts are rate limited, and
duplicate email addresses are rejected. The password stays hidden by default;
the shared server-side Show/Hide eye buttons preserve the form without saving.
Failed saves clear the password. Passwords are never stored in URLs or logged.
Names have their first letter capitalised for display only (preserving the
remaining letters); stored names and edit-field values retain their original case.

The shared header shows a profile icon beside the authenticated user's first
name and surname. The backend's `GET /me` response supplies `firstName` and
`surname` alongside the existing account ID and role, for both customers and
staff. Names are HTML-escaped, are reloaded after session refresh, and are not
displayed when logged out. Authenticated pages use `Cache-Control: no-store`.

## CSRF protection

Every state-changing request (POST, PUT, PATCH, DELETE) must carry an anti-CSRF
token, implemented in [csrfProtection.ts](src/controllers/csrfProtection.ts)
using the OWASP signed double-submit cookie pattern:

- Each visitor gets a random token, HMAC-signed with `CSRF_SECRET`, in an
  HttpOnly, Secure, `SameSite=Lax` cookie named `__Host-csrf` in every
  environment. Browsers treat `http://localhost` as secure, so use
  `localhost` (not `0.0.0.0` or a LAN IP) for local development.
- POST forms include it as a hidden `_csrf` field via
  [csrf_field.njk](src/views/partials/csrf_field.njk); add
  `{% include "partials/csrf_field.njk" %}` to any new POST form.
- Background requests (`basket.js`, `product-quantity.js`) also send it in the
  `x-csrf-token` header.
- Requests whose token is missing, unsigned or different from the cookie get
  `403` before any controller runs. The `_csrf` field is removed from the body,
  so it is never forwarded to the backend.

This runs alongside the same-origin check in
[originGuard.ts](src/controllers/originGuard.ts). GET requests must not change
state.

`CSRF_SECRET` is required (at least 32 characters) and the app refuses to start
without it. Generate one locally with `openssl rand -base64 48` and add it to
`.env`. In Azure it comes from the `CSRF-SECRET` Key Vault secret.

## Development checks

The home page's featured products use a small browser-side carousel script.
Three products are visible and each arrow moves by one product without navigating.
The row also supports touch/trackpad scrolling and keyboard arrows, and respects
reduced-motion preferences. Without JavaScript, the product row remains scrollable.
These are curated featured products, not automatically ranked by sales.

Use Node.js 22 (see [.nvmrc](.nvmrc)) and install dependencies with `npm ci`.

| Command | Purpose |
| --- | --- |
| `npm run build` | Type-check and bundle the application. |
| `npm run lint` | Check lint rules, formatting and import order with Biome; warnings also fail. |
| `npm run lint:fix` | Apply safe automatic fixes and report remaining issues. |
| `npm test` | Run Vitest once; failing or missing tests fail the command. |

[biome.json](biome.json) defines recommended lint rules, two-space
indentation, single JavaScript quotes and semicolons. Generated files and
Git-ignored files are excluded.

Husky installs the [pre-push hook](.husky/pre-push) during `npm ci`.
It runs `npm run lint` and blocks pushes on failure. Fix diagnostics with
`npm run lint:fix` and resolve any remaining issues before retrying.
Local hooks can be bypassed, so CI runs the checks independently.

## Reset password page

Set `BACKEND_URL` to the backend origin. The reset email link should point to
`/reset_password` with both `email` and `token` query parameters.

Opening the link does not render the form directly. The controller
([resetPasswordController.ts](src/controllers/resetPasswordController.ts), using
[resetLinkService.ts](src/services/resetLinkService.ts)) saves the email and
token in a 15-minute `__Host-reset-link` cookie (HttpOnly, Secure, SameSite=Lax)
and immediately redirects (303) to `/reset_password` without query parameters.
This keeps the token out of the address bar, browser history and referrers, and
it is never rendered into the page HTML. Incomplete links clear any saved link.
The reset page responds with `Cache-Control: no-store` and
`Referrer-Policy: no-referrer`. The email is displayed read-only from the saved
link; without a valid saved link the page asks the user to request a new one.
Each password field has its own Show/Hide control.
The page is rendered server-side by [resetPasswordController.ts](src/controllers/resetPasswordController.ts)
using [resetPasswordService.ts](src/services/resetPasswordService.ts).
The password Show/Hide eye is also server-side: it is a submit button that posts
to `/reset_password/toggle-password` (or `/login/toggle-password` on the login
page), and [passwordVisibilityService.ts](src/services/passwordVisibilityService.ts)
decides which fields to re-render as visible. No browser JavaScript is used.
Submitting the form posts to `/reset_password`, where the server checks that the
new password has at least 8 characters, one number and one special character,
and that both passwords match. The frontend then posts the email and token from
the saved link, with the new password, to the backend's `/reset-password`
endpoint; email or token fields submitted in the form are ignored. The backend
validates the single-use token and saves the hashed password in the database;
its response is shown on the reset page, and the saved link is cleared after a
successful reset. Errors are shown under each field.

## Admin portal (frontend integration)

The dashboard includes a read-only **Discount codes** table showing codes,
discounts, statuses and expiry dates. This currently uses explicitly labelled
dummy data (`demoDiscountCodes` in `src/services/adminService.ts`), including
active, expired and disabled examples. No discount API is called and these
sample codes cannot be applied to orders. Replace the demo data with the real
admin-only discount-code endpoint once that backend work is merged.

The existing login form redirects users to `/admin` when the backend's successful
`POST /login` response includes `customer.role: "admin"`. Customer login and
return destinations are unchanged. The frontend does not contain an admin
password, create accounts, connect to PostgreSQL, or grant access by email.
The backend must provision `admin@friendshop.com` with the agreed password,
store its password hash, and authenticate it using the existing login endpoint.

The portal is rendered by [adminController.ts](src/controllers/adminController.ts)
using [adminService.ts](src/services/adminService.ts). It uses the existing
HttpOnly session cookies and sends the access token to the backend as a Bearer
token. Every request checks `/me`; only `role: "admin"` can access the page or
submit a reorder. The admin sidebar link is visible only to verified admins.
Responses use `Cache-Control: no-store`; stock changes are POST-only and protected
by the application's same-origin and CSRF token middleware.

### Backend API required (not implemented in this frontend)

These are proposed contracts for the backend implementation, not existing
endpoints. Until the backend supports them, admin access/data will not work.
Errors are displayed explicitly; missing data is never displayed as zero totals.

- `POST /login`: keep the existing token response and add
  `customer: { "role": "admin" }` for administrators. Other users must not be able
  to assign themselves a role during login or registration.
- `GET /me`: keep `customerId` and add a trusted `role` (`"admin"` or `"customer"`).
  Check the stored role on the backend, including after session refresh.
- `GET /admin/dashboard?period=today|week|month`: require a valid admin access
  token and return the following JSON:

  ```json
  {
    "period": "today",
    "totalOrders": 12,
    "revenue": 1234.50,
    "currency": "GBP",
    "lowStockProducts": [
      { "productID": 1, "productName": "Example product", "productStock": 0 },
      { "productID": 2, "productName": "Another product", "productStock": 4 }
    ]
  }
  ```

  Compute totals in PostgreSQL on the backend. `today` means local midnight
  onward, `week` means Monday midnight onward, and `month` means the first day
  of the current month onward, each through the current time. Use one explicit
  business timezone for all boundaries (proposed: `Europe/London`).
  `totalOrders` is a distinct order count, not the sum of item quantities.
  Revenue is a numeric amount in pounds, not pennies or a formatted string;
  agree eligible order statuses on the backend (proposed: paid/completed orders,
  excluding cancelled/refunded orders). The current schema has no historical
  order-line price: the backend needs that information to calculate accurate
  historical revenue rather than using today's product prices.
  Return **all** current products with `productStock < 5`, independent of the
  sales period. Quantities must be nonnegative integers. Zero-stock products
  are separated into a prominent red section; quantities 1-4 show amber alerts.
- `POST /admin/products/:id/reorder`: require admin authorisation, accept no
  quantity from the frontend, and atomically increment the database's
  `productStock` by **20**. Return HTTP 200 with
  `{ "product": { "productID": 1, "productName": "Example product", "productStock": 20 } }`.
  This is a simple inventory increment, not a supplier purchase order.
  Return 404 for an unknown product, 401 for an invalid/expired session, and
  403 for a non-admin. Never rely on the frontend to enforce these permissions.
  Each successful reorder is recorded in the admin audit log in the same
  transaction.
- `GET /admin/audit-log?limit=20`: require admin authorisation and return the
  latest admin changes as `{ "entries": [{ "id", "occurredAt", "actorEmail",
  "action", "description" }] }`, where `occurredAt` is an ISO 8601 timestamp.

The dashboard's **Admin activity log** section shows the latest 20 changes,
newest first, with times in UK time. The frontend only reads the log; entries
are created by the backend, so browser requests cannot add or alter them. If
the log cannot be loaded, only that section shows an error and the rest of the
dashboard still works.

The period dropdown uses an **Update overview** submit button, with no browser
JavaScript. Reorder success redirects back to the selected period and fetches
fresh stock from the backend. A failed/uncertain update shows an error rather
than changing the displayed quantity optimistically; refresh before retrying an
uncertain update to avoid adding stock twice.

## Continuous integration

The [Frontend CI workflow](.github/workflows/github-actions.yml) installs
locked dependencies, builds, lints and runs Vitest on:

- Opened, updated, reopened and ready-for-review pull requests.
- Pushes to `main` or `master`, including merged branches.
- Merge queue checks, if enabled.

Any failed step fails the **Build, lint and test** check.

### Required GitHub configuration: block failing PRs

A workflow alone cannot block merging. A repository administrator must
create an **Active** branch ruleset in **Settings > Rules > Rulesets**:

1. Target `main`.
2. Enable **Require a pull request before merging**.
3. Enable **Require status checks to pass** and select **Build, lint and test**
   from the **GitHub Actions** app after this workflow has run once.
4. Enable **Require branches to be up to date before merging**, or use a
   merge queue.
5. Leave the bypass list empty to prevent overrides.

These settings must be applied in GitHub; they are not configured by the
workflow file.
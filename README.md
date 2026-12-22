# The Coast & Crown

Online shop for **thecoastandcrown.com**: natural beauty, fashion and home pieces from the Ivory Coast, shipped across the USA.

- Static site hosted on GitHub Pages (`index.html`, `shop.html`)
- Logo files: `assets/` (letters converted to shapes, so they never depend on a font)
- Products: `js/products.js` (sample data, only used if the database isn't connected)
- Payments: PayPal, through the Supabase Edge Function in `supabase/functions/checkout/`
- Fonts: Fraunces (soft, rounded) and Jost, both under the SIL Open Font License, self-hosted in `fonts/`

## Back store
- `admin.html`: private back store (sign in, add/edit/hide/delete products, photos, prices, stock)
- `supabase/setup.sql`: run once in Supabase > SQL Editor to create the products table, photo storage and access rules
- `js/config.js`: the Supabase project address and publishable key (never the secret key)

## Orders and payments
- `checkout.html` + `js/checkout.js`: address form and PayPal buttons. They only send product ids, quantities and the address
- `supabase/orders.sql`: orders, prices, shipping, NC tax by county, stock. Run after `setup.sql`
- `supabase/functions/checkout/index.ts`: talks to PayPal. Deploy with "Verify JWT" OFF (it does its own checks)
- Secrets, in Supabase > Edge Functions > Secrets only: `PAYPAL_SANDBOX_CLIENT_ID`, `PAYPAL_SANDBOX_SECRET`, `PAYPAL_LIVE_SECRET`, and `PAYPAL_LIVE_CLIENT_ID` if it differs from the one in the function
- Shop mode, in the `shop_settings` table: `sandbox` (only the signed-in admin can check out, pretend money), `live`, or `closed`
- `supabase/subscribers.sql`: the email sign-up list, shown in the back store under "Email list"
- NC tax rates are in the `nc_tax_rates` table, from ncdor.gov. Check for changes every quarter

# The Coast & Crown

Online shop for **thecoastandcrown.com**: natural beauty, fashion and home pieces from the Ivory Coast, shipped across the USA.

- Static site hosted on GitHub Pages (`index.html`, `shop.html`)
- Logo files: `assets/` (letters converted to shapes, so they never depend on a font)
- Products: `js/products.js` (sample data for now; moving to Supabase)
- Payments: PayPal Checkout (coming next)
- Fonts: Cormorant Garamond and Jost, both under the SIL Open Font License, self-hosted in `fonts/`

## Back store
- `admin.html`: private back store (sign in, add/edit/hide/delete products, photos, prices, stock)
- `supabase/setup.sql`: run once in Supabase > SQL Editor to create the products table, photo storage and access rules
- `js/config.js`: the Supabase project address and publishable key (never the secret key)

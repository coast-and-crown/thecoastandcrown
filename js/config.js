// Connection to the shop's Supabase database.
// Fill in both values from Supabase > Project Settings > API (or "Connect").
// The publishable (anon) key is meant to be public: the database's access
// rules decide what it can do. NEVER put the secret / service_role key here.
window.CC_CONFIG = {
  // Shown only until the real rates load from the database (shop_settings table)
  shippingFlat: 7.95,
  freeShippingOver: null,
  // The PayPal Client ID now lives in supabase/functions/checkout/index.ts
  supabaseUrl: "https://cvvnvrjclcekreeodxwo.supabase.co",
  supabaseKey: "sb_publishable_dP18Trq0TMAudT_zAxxE1g_GTMdFdjs"
};

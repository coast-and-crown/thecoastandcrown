// Connection to the shop's Supabase database.
// Fill in both values from Supabase > Project Settings > API (or "Connect").
// The publishable (anon) key is meant to be public: the database's access
// rules decide what it can do. NEVER put the secret / service_role key here.
window.CC_CONFIG = {
  shippingFlat: 7.95,        // US$ per order (USPS)
  freeShippingOver: 75,      // free shipping when the basket reaches this amount
  // PayPal Client ID (Live). Public by design; the Secret never goes here.
  paypalClientId: "BAApOKkHKsxULov6GV3RGVNYaelybcDE-w0Sel6drMtV324VYcde1nJUgHF_eOggraqn9ylRL01Tqgckyk",
  supabaseUrl: "https://cvvnvrjclcekreeodxwo.supabase.co",
  supabaseKey: "sb_publishable_dP18Trq0TMAudT_zAxxE1g_GTMdFdjs"
};

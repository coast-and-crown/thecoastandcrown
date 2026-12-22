// Loads products: from the Supabase database once it is connected,
// otherwise the sample products in products.js.
window.ccDb = (function () {
  const cfg = window.CC_CONFIG || {};
  const ready = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);
  const client = ready ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey) : null;

  async function loadProducts() {
    if (!client) return { products: PRODUCTS, live: false };
    const [{ data, error }, s] = await Promise.all([
      client.from("products")
        .select("id,name,category,price,description,image_url,stock")
        .eq("active", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false }),
      client.from("shop_settings").select("shipping_flat,free_shipping_over")
    ]);
    if (error) { console.error(error); return { products: [], live: true, error: true }; }
    const rates = s.data && s.data[0];
    return {
      live: true,
      settings: rates ? { shippingFlat: Number(rates.shipping_flat), freeShippingOver: rates.free_shipping_over === null ? null : Number(rates.free_shipping_over) } : null,
      products: data.map(p => ({
        id: p.id, name: p.name, category: p.category, price: Number(p.price),
        desc: p.description || "", image: p.image_url || "", stock: p.stock
      }))
    };
  }
  // Talk to the checkout function. Sends your sign-in along when you are signed in to the back store.
  async function checkout(body) {
    let token = "";
    try { token = (await client.auth.getSession()).data.session?.access_token || ""; } catch (e) {}
    let res, data;
    try {
      res = await fetch(cfg.supabaseUrl + "/functions/v1/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: cfg.supabaseKey, ...(token ? { Authorization: "Bearer " + token } : {}) },
        body: JSON.stringify(body)
      });
      data = await res.json();
    } catch (e) { throw Object.assign(new Error("We couldn't reach the shop. Please check your connection and try again."), { code: "NETWORK" }); }
    if (!res.ok) throw Object.assign(new Error(data.error || "Something went wrong. Please try again."), { code: data.code });
    return data;
  }
  // The drawing shown while a product has no photo
  const standIn = c => ({ beauty: "images/natural-beauty.webp", hair: "images/hair-care.webp" })[c] || `assets/window-${c}.svg`;
  return { client, ready, loadProducts, checkout, standIn };
})();

// Loads products: from the Supabase database once it is connected,
// otherwise the sample products in products.js.
window.ccDb = (function () {
  const cfg = window.CC_CONFIG || {};
  const ready = !!(cfg.supabaseUrl && cfg.supabaseKey && window.supabase);
  const client = ready ? window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey) : null;

  async function loadProducts() {
    if (!client) return { products: PRODUCTS, live: false };
    const { data, error } = await client.from("products")
      .select("id,name,category,price,description,image_url,stock")
      .eq("active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false });
    if (error) { console.error(error); return { products: [], live: true, error: true }; }
    return {
      live: true,
      products: data.map(p => ({
        id: p.id, name: p.name, category: p.category, price: Number(p.price),
        desc: p.description || "", image: p.image_url || "", stock: p.stock
      }))
    };
  }
  return { client, ready, loadProducts };
})();

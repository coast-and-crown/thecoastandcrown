// Shared site behaviour: mobile menu, cart drawer, shop grid, newsletter.
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const money = n => "$" + n.toFixed(2);

  // --- Storage (safe) ---
  function loadCart() {
    try { return JSON.parse(localStorage.getItem("cc_cart") || "{}"); } catch (e) { return {}; }
  }
  let cart = loadCart();
  function saveCart() {
    try { localStorage.setItem("cc_cart", JSON.stringify(cart)); } catch (e) {}
    renderCart();
  }

  // --- Mobile menu ---
  const toggle = $(".menu-toggle"), links = $(".nav-links");
  if (toggle) toggle.addEventListener("click", () => links.classList.toggle("open"));

  // --- Cart drawer ---
  const drawer = $(".drawer"), overlay = $(".overlay");
  function openCart() { drawer.classList.add("open"); overlay.classList.add("show"); }
  function closeCart() { drawer.classList.remove("open"); overlay.classList.remove("show"); }
  document.querySelectorAll(".cart-btn").forEach(b => b.addEventListener("click", openCart));
  $(".drawer-head button").addEventListener("click", closeCart);
  overlay.addEventListener("click", closeCart);

  function product(id) { return PRODUCTS.find(p => p.id === id); }

  function renderCart() {
    const ids = Object.keys(cart).filter(id => product(id));
    const count = ids.reduce((s, id) => s + cart[id], 0);
    document.querySelectorAll(".cart-count").forEach(el => el.textContent = count);
    const box = $(".drawer-items");
    if (!ids.length) { box.innerHTML = '<p style="color:var(--muted)">Your basket is empty.</p>'; }
    else {
      box.innerHTML = ids.map(id => {
        const p = product(id);
        return `<div class="line"><div><strong>${p.name}</strong><br>${money(p.price)}</div>
          <div class="qty"><button data-dec="${id}">−</button> ${cart[id]} <button data-inc="${id}">+</button></div></div>`;
      }).join("");
    }
    const total = ids.reduce((s, id) => s + product(id).price * cart[id], 0);
    $(".total-amount").textContent = money(total);
  }

  document.addEventListener("click", e => {
    const t = e.target;
    if (t.dataset.add) { cart[t.dataset.add] = (cart[t.dataset.add] || 0) + 1; saveCart(); openCart(); }
    if (t.dataset.inc) { cart[t.dataset.inc]++; saveCart(); }
    if (t.dataset.dec) { cart[t.dataset.dec]--; if (cart[t.dataset.dec] <= 0) delete cart[t.dataset.dec]; saveCart(); }
  });

  $(".checkout").addEventListener("click", () => {
    $(".checkout-note").textContent = "Secure PayPal checkout is coming soon.";
  });

  // --- Shop grid ---
  const grid = $("#grid");
  if (grid) {
    const params = new URLSearchParams(location.search);
    let current = params.get("c") || "all";
    function draw() {
      const list = PRODUCTS.filter(p => current === "all" || p.category === current);
      grid.innerHTML = list.map(p => `
        <article class="card">
          <div class="card-img" style="background:
            repeating-linear-gradient(45deg, rgba(255,255,255,.08) 0 12px, transparent 12px 24px), ${p.color}">
            ${p.image ? `<img src="${p.image}" alt="${p.name}">` : p.name}
            ${p.sample ? '<span class="badge">Sample</span>' : ""}
          </div>
          <div class="card-body">
            <span class="card-cat">${CATEGORY_LABELS[p.category]}</span>
            <h3>${p.name}</h3>
            <p>${p.desc}</p>
            <div class="card-foot"><span class="price">${money(p.price)}</span>
              <button class="add" data-add="${p.id}">Add to basket</button></div>
          </div>
        </article>`).join("");
      document.querySelectorAll(".filters button").forEach(b =>
        b.classList.toggle("active", b.dataset.f === current));
    }
    document.querySelectorAll(".filters button").forEach(b =>
      b.addEventListener("click", () => { current = b.dataset.f; draw(); }));
    draw();
  }

  // --- Newsletter (placeholder until connected to Supabase) ---
  const form = $("#join-form");
  if (form) form.addEventListener("submit", e => {
    e.preventDefault();
    $(".form-note").textContent = "Thank you! Email sign-up opens very soon.";
    form.reset();
  });

  const yr = $("#year"); if (yr) yr.textContent = new Date().getFullYear();
  renderCart();
})();

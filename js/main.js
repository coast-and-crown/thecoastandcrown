// Shared site behaviour: mobile menu, basket, shop grid, newsletter.
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const money = n => "$" + n.toFixed(2);
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  function loadCart() {
    try { return JSON.parse(localStorage.getItem("cc_cart") || "{}"); } catch (e) { return {}; }
  }
  let cart = loadCart();
  function saveCart() {
    try { localStorage.setItem("cc_cart", JSON.stringify(cart)); } catch (e) {}
    renderCart();
  }

  const toggle = $(".menu-toggle"), links = $(".nav-links");
  if (toggle) toggle.addEventListener("click", () => {
    const open = links.classList.toggle("open");
    toggle.setAttribute("aria-expanded", open);
  });

  const drawer = $(".drawer"), overlay = $(".overlay");
  function openCart() { drawer.classList.add("open"); overlay.classList.add("show"); }
  function closeCart() { drawer.classList.remove("open"); overlay.classList.remove("show"); }
  document.querySelectorAll(".cart-btn").forEach(b => b.addEventListener("click", openCart));
  $(".drawer-head button").addEventListener("click", closeCart);
  overlay.addEventListener("click", closeCart);

  const product = id => PRODUCTS.find(p => p.id === id);

  function renderCart() {
    const ids = Object.keys(cart).filter(id => product(id));
    const count = ids.reduce((s, id) => s + cart[id], 0);
    document.querySelectorAll(".cart-count").forEach(el => el.textContent = count);
    const box = $(".drawer-items");
    box.innerHTML = ids.length ? ids.map(id => {
      const p = product(id);
      return `<div class="line"><div><strong>${esc(p.name)}</strong><br>${money(p.price)}</div>
        <div class="qty"><button data-dec="${p.id}" aria-label="Remove one">−</button>${cart[id]}<button data-inc="${p.id}" aria-label="Add one">+</button></div></div>`;
    }).join("") : '<p style="color:var(--muted);padding:14px 0">Your basket is empty.</p>';
    $(".total-amount").textContent = money(ids.reduce((s, id) => s + product(id).price * cart[id], 0));
  }

  document.addEventListener("click", e => {
    const t = e.target.closest("[data-add],[data-inc],[data-dec]");
    if (!t) return;
    if (t.dataset.add) { cart[t.dataset.add] = (cart[t.dataset.add] || 0) + 1; saveCart(); openCart(); }
    if (t.dataset.inc) { cart[t.dataset.inc]++; saveCart(); }
    if (t.dataset.dec) { cart[t.dataset.dec]--; if (cart[t.dataset.dec] <= 0) delete cart[t.dataset.dec]; saveCart(); }
  });

  $(".checkout").addEventListener("click", () => {
    $(".checkout-note").textContent = "Secure PayPal checkout is coming soon.";
  });

  const grid = $("#grid");
  if (grid) {
    let current = new URLSearchParams(location.search).get("c") || "all";
    function draw() {
      const list = PRODUCTS.filter(p => current === "all" || p.category === current);
      grid.innerHTML = list.map(p => `
        <article class="card">
          <div class="card-img">
            ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}">` : '<span class="ph">Photo coming soon</span>'}
            ${p.sample ? '<span class="badge">Sample</span>' : ""}
          </div>
          <div class="card-body">
            <span class="card-cat">${CATEGORY_LABELS[p.category]}</span>
            <h3>${esc(p.name)}</h3>
            <p>${esc(p.desc)}</p>
            <div class="card-foot"><span class="price">${money(p.price)}</span>
              <button class="add" data-add="${p.id}">Add to basket</button></div>
          </div>
        </article>`).join("");
      document.querySelectorAll(".filters button").forEach(b => b.classList.toggle("active", b.dataset.f === current));
      const title = $("#shop-title");
      if (title) title.textContent = current === "all" ? "The Collection" : CATEGORY_LABELS[current];
    }
    document.querySelectorAll(".filters button").forEach(b =>
      b.addEventListener("click", () => { current = b.dataset.f; draw(); }));
    draw();
  }

  const form = $("#join-form");
  if (form) form.addEventListener("submit", e => {
    e.preventDefault();
    $(".form-note").textContent = "Thank you. Email sign-up opens very soon.";
    form.reset();
  });

  const yr = $("#year"); if (yr) yr.textContent = new Date().getFullYear();
  renderCart();
})();

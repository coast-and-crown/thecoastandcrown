// Shared site behaviour: mobile menu, basket, shop grid, newsletter.
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const money = n => "$" + Number(n).toFixed(2);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  let items = [];   // products currently on sale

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

  const product = id => items.find(p => String(p.id) === String(id));
  const maxQty = p => (typeof p.stock === "number" ? p.stock : 99);

  function renderCart() {
    // drop anything no longer on sale, and keep quantities within stock
    Object.keys(cart).forEach(id => {
      const p = product(id);
      if (!items.length) return;
      if (!p || maxQty(p) <= 0) delete cart[id];
      else if (cart[id] > maxQty(p)) cart[id] = maxQty(p);
    });
    const ids = Object.keys(cart).filter(id => product(id));
    const count = ids.reduce((s, id) => s + cart[id], 0);
    document.querySelectorAll(".cart-count").forEach(el => el.textContent = count);
    const box = $(".drawer-items");
    box.innerHTML = ids.length ? ids.map(id => {
      const p = product(id);
      return `<div class="line"><img class="thumb" src="${esc(p.image || window.ccDb.standIn(p.category))}" alt=""><div class="line-info"><strong>${esc(p.name)}</strong><span class="line-price">${money(p.price * cart[id])}</span>
        <div class="qty"><button data-dec="${esc(id)}" aria-label="Remove one ${esc(p.name)}">−</button><span>${cart[id]}</span><button data-inc="${esc(id)}" aria-label="Add one ${esc(p.name)}"${cart[id] >= maxQty(p) ? " disabled" : ""}>+</button><button class="remove" data-del="${esc(id)}" aria-label="Remove ${esc(p.name)}">Remove</button></div></div></div>`;
    }).join("") : '<p style="color:var(--muted);padding:14px 0">Your basket is empty.</p>';
    const cfg = window.CC_CONFIG || {}, flat = Number(cfg.shippingFlat ?? 7.95), freeAt = cfg.freeShippingOver == null ? Infinity : Number(cfg.freeShippingOver);
    const sub = ids.reduce((s, id) => s + product(id).price * cart[id], 0);
    const ship = !ids.length || sub >= freeAt ? 0 : flat;
    $(".sub-amount").textContent = money(sub);
    $(".ship-amount").textContent = ids.length ? (ship ? money(ship) : "Free") : "—";
    $(".total-amount").textContent = money(sub + ship);
    $(".ship-nudge").textContent = !ids.length || freeAt === Infinity ? "" : sub < freeAt ? `Add ${money(freeAt - sub)} more for free US shipping.` : "You get free US shipping.";
  }

  document.addEventListener("click", e => {
    const t = e.target.closest("[data-add],[data-inc],[data-dec],[data-del]");
    if (!t || t.disabled) return;
    const id = t.dataset.add || t.dataset.inc || t.dataset.dec || t.dataset.del, p = product(id);
    if (t.dataset.del) { delete cart[id]; return saveCart(); }
    if (t.dataset.add && p) { cart[id] = Math.min((cart[id] || 0) + 1, maxQty(p)); saveCart(); openCart(); }
    if (t.dataset.inc && p) { cart[id] = Math.min(cart[id] + 1, maxQty(p)); saveCart(); }
    if (t.dataset.dec) { cart[id]--; if (cart[id] <= 0) delete cart[id]; saveCart(); }
  });

  $(".checkout").addEventListener("click", () => {
    if (Object.keys(cart).some(id => product(id))) location.href = "checkout.html";
    else $(".checkout-note").textContent = "Your basket is empty.";
  });

  const grid = $("#grid");
  let current = new URLSearchParams(location.search).get("c") || "all";
  function draw(state) {
    if (!grid) return;
    if (state === "loading") { grid.innerHTML = '<p class="empty">Loading the collection…</p>'; return; }
    const list = items.filter(p => current === "all" || p.category === current);
    grid.innerHTML = list.length ? list.map(p => {
      const sold = typeof p.stock === "number" && p.stock <= 0;
      return `<article class="card">
          <div class="card-img">
            ${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">` : `<img class="stand-in" src="${esc(window.ccDb.standIn(p.category))}" alt=""><span class="ph">Photo coming soon</span>`}
            ${sold ? '<span class="badge">Sold out</span>' : p.sample ? '<span class="badge">Sample</span>' : ""}
          </div>
          <div class="card-body">
            <span class="card-cat">${esc(CATEGORY_LABELS[p.category] || "")}</span>
            <h3>${esc(p.name)}</h3>
            <p>${esc(p.desc)}</p>
            <div class="card-foot"><span class="price">${money(p.price)}</span>
              <button class="add" data-add="${esc(p.id)}"${sold ? " disabled" : ""}>${sold ? "Sold out" : "Add to basket"}</button></div>
          </div>
        </article>`;
    }).join("") : '<p class="empty">New pieces are arriving soon.</p>';
    document.querySelectorAll(".filters button").forEach(b => b.classList.toggle("active", b.dataset.f === current));
    const title = $("#shop-title");
    if (title) title.textContent = current === "all" ? "The collection" : CATEGORY_LABELS[current];
  }
  document.querySelectorAll(".filters button").forEach(b =>
    b.addEventListener("click", () => { current = b.dataset.f; draw(); }));

  const form = $("#join-form");
  if (form) form.addEventListener("submit", async e => {
    e.preventDefault();
    const btn = $("button", form), note = $(".form-note"), fail = "That didn't work. Please try again in a moment.";
    btn.disabled = true; note.textContent = "One moment…";
    try {
      const { error } = window.ccDb.client ? await window.ccDb.client.rpc("join_list", { p_email: $("#email").value }) : { error: {} };
      note.textContent = !error ? "Thank you. You're on the list." : error.code === "P0001" ? error.message : fail;
      if (!error) form.reset();
    } catch (err) { note.textContent = fail; }
    btn.disabled = false;
  });

  const yr = $("#year"); if (yr) yr.textContent = new Date().getFullYear();

  draw("loading");
  window.ccDb.loadProducts().then(r => {
    items = r.products;
    if (r.settings) document.querySelectorAll(".ship-rate").forEach(el => el.textContent = r.settings.shippingFlat ? `${money(r.settings.shippingFlat)} per order, whatever its size` : "free at the moment");
    if (r.settings) Object.assign(window.CC_CONFIG, r.settings);   // shipping rates from the database
    draw();
    renderCart();
  });
  renderCart();
})();
